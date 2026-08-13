import { paperPositionRepository } from "../../db/repositories/paperPositionRepository.js";
import { tradeFeatureSnapshotRepository } from "../../db/repositories/tradeFeatureSnapshotRepository.js";
import { tradeQualityScoringService } from "./tradeQualityScoringService.js";
import { positionMarketTimelineRepository } from "../../db/repositories/positionMarketTimelineRepository.js";
import type { OutcomeLabel, TradeOutcomeAnalysis } from "./types.js";

function minutesBetween(start?: string | null, end?: string | null) {
  if (!start || !end) return 0;
  return Math.max(0, Math.floor((new Date(end).getTime() - new Date(start).getTime()) / 60_000));
}

export function timelineMilestones(input: {
  timeline: Array<Record<string, unknown>>;
  entryPriceUsd: number;
  openedAt: string | null;
}) {
  const points = input.timeline.flatMap((row) => {
    const container = (row.marketSnapshot ?? {}) as Record<string, unknown>;
    const market = container.pair && typeof container.pair === "object"
      ? container.pair as Record<string, unknown> : container;
    const price = Number(market.priceUsd);
    const observedAt = row.observedAt instanceof Date ? row.observedAt : new Date(String(row.observedAt));
    return Number.isFinite(price) && !Number.isNaN(observedAt.getTime()) ? [{ price, observedAt }] : [];
  }).sort((a, b) => a.observedAt.getTime() - b.observedAt.getTime());
  const openedAt = input.openedAt ? new Date(input.openedAt) : null;
  const minutesAt = (point?: { observedAt: Date }) => point && openedAt
    ? Math.max(0, Math.floor((point.observedAt.getTime() - openedAt.getTime()) / 60_000))
    : null;
  const firstAtMultiple = (multiple: number) => points.find((point) => point.price >= input.entryPriceUsd * multiple);
  const maximum = points.reduce<{ price: number; observedAt: Date } | undefined>(
    (best, point) => !best || point.price > best.price ? point : best,
    undefined
  );
  return {
    timeToMaxGainMinutes: minutesAt(maximum),
    timeTo2xMinutes: minutesAt(firstAtMultiple(2)),
    timeTo3xMinutes: minutesAt(firstAtMultiple(3)),
    timeTo5xMinutes: minutesAt(firstAtMultiple(5))
  };
}

export function labelOutcome(input: {
  finalReturnPercent: number;
  maxGainPercent: number;
  exitReason: string | null;
  didStopOut: boolean;
  didEmergencyExit: boolean;
  didLiquidityCollapse: boolean;
  holdTimeMinutes: number;
}): OutcomeLabel {
  if (input.didLiquidityCollapse) return "LIQUIDITY_COLLAPSE";
  if (input.didEmergencyExit) return "EMERGENCY_EXIT";
  if (input.didStopOut) return "STOP_LOSS";
  if (input.finalReturnPercent >= 900) return "MOONSHOT";
  if (input.finalReturnPercent >= 400) return "WINNER_5X";
  if (input.finalReturnPercent >= 200) return "WINNER_3X";
  if (input.finalReturnPercent >= 100) return "WINNER_2X";
  if (input.finalReturnPercent >= 15) return "SMALL_WIN";
  if (input.finalReturnPercent > -10) return "BREAKEVEN";
  if (input.finalReturnPercent <= -20 && input.maxGainPercent < 25) return "FALSE_POSITIVE";
  if (input.exitReason === "TIME_EXIT") return "TIME_EXIT";
  return input.finalReturnPercent < 0 ? "SMALL_LOSS" : "UNKNOWN";
}

export const tradeOutcomeLabelingService = {
  async analyzePaperPosition(paperPositionId: string, strategyConfigVersionId: string | null): Promise<TradeOutcomeAnalysis | null> {
    const position = await paperPositionRepository.findPaperTradingById(paperPositionId);
    if (!position || ["OPEN", "PARTIALLY_CLOSED"].includes(position.status)) return null;
    const entrySnapshot = await tradeFeatureSnapshotRepository.findEntryForPosition(paperPositionId);
    const timeline = await positionMarketTimelineRepository.list(paperPositionId);
    const market = (entrySnapshot?.marketFeaturesJson ?? {}) as Record<string, unknown>;
    const smartWallet = (entrySnapshot?.smartWalletFeaturesJson ?? {}) as Record<string, unknown>;
    const finalReturnPercent = position.realizedPnlPercent ?? 0;
    const maxGainPercent = position.maxGainPercent ?? Math.max(0, finalReturnPercent);
    const maxDrawdownPercent = position.maxDrawdownPercent ?? Math.min(0, finalReturnPercent);
    const holdTimeMinutes = minutesBetween(position.openedAt, position.closedAt ?? position.updatedAt);
    const exitReason = position.exitReason ?? position.status;
    const didHit2x = maxGainPercent >= 100;
    const didHit3x = maxGainPercent >= 200;
    const didHit5x = maxGainPercent >= 400;
    const didStopOut = position.status === "STOPPED_OUT" || exitReason === "STOP_LOSS";
    const didEmergencyExit = position.status === "EMERGENCY_CLOSED" || exitReason === "EMERGENCY_EXIT";
    const didLiquidityCollapse = exitReason === "LIQUIDITY_COLLAPSE" || (
      (position.entryLiquidityUsd ?? 0) > 0 &&
      (position.currentLiquidityUsd ?? Number.POSITIVE_INFINITY) <= (position.entryLiquidityUsd ?? 0) * 0.6
    );
    const priceChange5m = Number(market.priceChange5m ?? 0);
    const liquidityUsd = Number(market.liquidityUsd ?? position.entryLiquidityUsd ?? 0);
    const smartWalletBuys30m = Number(smartWallet.smartWalletBuys30m ?? 0);
    const smartWalletScore = Number(smartWallet.averageSmartWalletScore ?? 0);
    const capturedPeakRatio = maxGainPercent > 0 ? finalReturnPercent / maxGainPercent : 0;
    const gainGivebackPercent = Math.max(0, maxGainPercent - finalReturnPercent);
    const milestones = timelineMilestones({
      timeline,
      entryPriceUsd: position.averageEntryPriceUsd || position.entryPriceUsd,
      openedAt: position.openedAt
    });
    const analysisBase = {
      paperPositionId: position.id,
      buySignalId: position.buySignalId,
      strategyConfigVersionId:
        typeof entrySnapshot?.strategyConfigVersionId === "string"
          ? entrySnapshot.strategyConfigVersionId
          : strategyConfigVersionId,
      tokenAddress: position.tokenAddress,
      pairAddress: position.pairAddress,
      outcomeLabel: labelOutcome({
        finalReturnPercent,
        maxGainPercent,
        exitReason,
        didStopOut,
        didEmergencyExit,
        didLiquidityCollapse,
        holdTimeMinutes
      }),
      finalReturnPercent,
      finalReturnMultiple: Math.max(0, 1 + finalReturnPercent / 100),
      realizedPnlUsd: position.realizedPnlUsd,
      maxGainPercent,
      maxGainMultiple: Math.max(1, 1 + maxGainPercent / 100),
      maxDrawdownPercent,
      timeToMaxGainMinutes: maxGainPercent > 0 ? milestones.timeToMaxGainMinutes : null,
      timeTo2xMinutes: didHit2x ? milestones.timeTo2xMinutes : null,
      timeTo3xMinutes: didHit3x ? milestones.timeTo3xMinutes : null,
      timeTo5xMinutes: didHit5x ? milestones.timeTo5xMinutes : null,
      holdTimeMinutes,
      exitReason,
      didHit2x,
      didHit3x,
      didHit5x,
      didStopOut,
      didEmergencyExit,
      didSmartWalletDumpBeforeExit: exitReason === "SMART_WALLET_DUMP",
      didLiquidityCollapse,
      didVolumeDie: exitReason === "VOLUME_DIED" || Number(position.currentVolume1h ?? 0) < Number(position.entryVolume1h ?? 0) * 0.2,
      wasEntryOverextended: priceChange5m > 80,
      wasLiquidityTooLow: liquidityUsd > 0 && liquidityUsd < 15000,
      wasSmartWalletConfirmationUseful: smartWalletBuys30m >= 2 && finalReturnPercent > 0 && smartWalletScore >= 60,
      wasMomentumUseful: priceChange5m > 0 && maxGainPercent >= 50,
      wasExitGood: finalReturnPercent > 0 && (maxGainPercent < 15 || capturedPeakRatio >= 0.5),
      wasExitTooEarly: didHit3x && finalReturnPercent < 100,
      wasExitTooLate: maxGainPercent >= 15 && gainGivebackPercent >= 15 && capturedPeakRatio < 0.35
    };
    return {
      ...analysisBase,
      tradeQualityScore: tradeQualityScoringService.score(analysisBase)
    };
  }
};
