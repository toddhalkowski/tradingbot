import { paperPositionRepository } from "../../db/repositories/paperPositionRepository.js";
import { tradeFeatureSnapshotRepository } from "../../db/repositories/tradeFeatureSnapshotRepository.js";
import { tradeQualityScoringService } from "./tradeQualityScoringService.js";
import type { OutcomeLabel, TradeOutcomeAnalysis } from "./types.js";

function minutesBetween(start?: string | null, end?: string | null) {
  if (!start || !end) return 0;
  return Math.max(0, Math.floor((new Date(end).getTime() - new Date(start).getTime()) / 60_000));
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
    const didLiquidityCollapse = exitReason === "LIQUIDITY_COLLAPSE";
    const priceChange5m = Number(market.priceChange5m ?? 0);
    const liquidityUsd = Number(market.liquidityUsd ?? position.entryLiquidityUsd ?? 0);
    const smartWalletBuys30m = Number(smartWallet.smartWalletBuys30m ?? 0);
    const smartWalletScore = Number(smartWallet.averageSmartWalletScore ?? 0);
    const analysisBase = {
      paperPositionId: position.id,
      buySignalId: position.buySignalId,
      strategyConfigVersionId,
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
      timeToMaxGainMinutes: maxGainPercent > 0 ? Math.min(holdTimeMinutes, Math.max(1, Math.round(holdTimeMinutes / 2))) : null,
      timeTo2xMinutes: didHit2x ? Math.min(holdTimeMinutes, Math.max(1, Math.round(holdTimeMinutes / 2))) : null,
      timeTo3xMinutes: didHit3x ? Math.min(holdTimeMinutes, Math.max(1, Math.round(holdTimeMinutes * 0.65))) : null,
      timeTo5xMinutes: didHit5x ? Math.min(holdTimeMinutes, Math.max(1, Math.round(holdTimeMinutes * 0.8))) : null,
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
      wasExitGood: finalReturnPercent > 0 && (!didHit2x || finalReturnPercent >= 50),
      wasExitTooEarly: didHit3x && finalReturnPercent < 100,
      wasExitTooLate: didHit2x && finalReturnPercent < 0
    };
    return {
      ...analysisBase,
      tradeQualityScore: tradeQualityScoringService.score(analysisBase)
    };
  }
};
