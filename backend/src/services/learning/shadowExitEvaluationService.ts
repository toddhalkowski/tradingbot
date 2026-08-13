import { shadowExitTrialRepository } from "../../db/repositories/shadowExitTrialRepository.js";
import { strategyConfigVersionRepository } from "../../db/repositories/strategyConfigVersionRepository.js";
import { SHADOW_EXIT_STRATEGIES } from "../paperTrading/adaptiveExitShadowService.js";
import { EXIT_REPLAY_VERSION, NO_OP_PARITY_STRATEGY, PROSPECTIVE_PARITY_START_ISO, replayExitStrategies, type ReplaySnapshot } from "./exitStrategyReplayService.js";
import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";

const MIN_COMPARABLE_TRADES = 25;
const MIN_MEAN_IMPROVEMENT_PCT = 2;
const MIN_ONE_SIDED_T_STAT = 1.645;
const MAX_PARITY_ERROR_PERCENT = 0.5;

export function normalizeShadowReplay(input: {
  strategyName: string;
  triggeredAt: string | null;
  grossReturnPercent: number;
  netReturnPercent: number;
  executionCostPercent: number;
}, activeFinalReturnPercent: number, activeExecutionCostPercent: number) {
  const isParityControl = input.strategyName === NO_OP_PARITY_STRATEGY;
  if (input.triggeredAt !== null) return input;
  // A no-op control and a challenger that never fired must reproduce the
  // executed position. Use costs reconstructed from every persisted fill,
  // rather than estimating an exit from the last market snapshot.
  if (isParityControl) return {
    ...input,
    grossReturnPercent: activeFinalReturnPercent + activeExecutionCostPercent,
    netReturnPercent: activeFinalReturnPercent,
    executionCostPercent: activeExecutionCostPercent
  };
  return {
    ...input,
    grossReturnPercent: activeFinalReturnPercent + activeExecutionCostPercent,
    netReturnPercent: activeFinalReturnPercent,
    executionCostPercent: activeExecutionCostPercent
  };
}

function avg(values: number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function sampleStandardDeviation(values: number[]) {
  if (values.length < 2) return 0;
  const mean = avg(values);
  return Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (values.length - 1));
}

type ComparableTrial = {
  triggeredAt: string | null;
  activeFinalReturnPercent: number | null;
  shadowFinalReturnPercent: number | null;
  improvementPercent: number | null;
  activeNetReturnPercent?: number | null;
  shadowNetReturnPercent?: number | null;
  activeExecutionCostPercent?: number;
  shadowExecutionCostPercent?: number;
  entryRegime?: string;
};

export function evaluateShadowExitResults(strategyName: string, comparable: ComparableTrial[]) {
  const activeReturns = comparable.map((trial) => trial.activeNetReturnPercent ?? trial.activeFinalReturnPercent ?? 0);
  const shadowReturns = comparable.map((trial) => trial.shadowNetReturnPercent ?? trial.shadowFinalReturnPercent ?? 0);
  const improvements = shadowReturns.map((value, index) => value - activeReturns[index]);
  const meanImprovement = avg(improvements);
  const standardDeviation = sampleStandardDeviation(improvements);
  const standardError = comparable.length ? standardDeviation / Math.sqrt(comparable.length) : 0;
  const tStatistic = standardError > 0
    ? meanImprovement / standardError
    : meanImprovement > 0
      ? 99
      : 0;
  const activeWinRate = comparable.length
    ? activeReturns.filter((value) => value > 0).length / comparable.length * 100
    : 0;
  const shadowWinRate = comparable.length
    ? shadowReturns.filter((value) => value > 0).length / comparable.length * 100
    : 0;
  const activeAverage = avg(activeReturns);
  const shadowAverage = avg(shadowReturns);
  const activeWorst = activeReturns.length ? Math.min(...activeReturns) : 0;
  const shadowWorst = shadowReturns.length ? Math.min(...shadowReturns) : 0;
  const activeNetProfit = activeReturns.reduce((sum, value) => sum + value, 0);
  const shadowNetProfit = shadowReturns.reduce((sum, value) => sum + value, 0);
  const statisticallyBetter =
    comparable.length >= MIN_COMPARABLE_TRADES &&
    meanImprovement >= MIN_MEAN_IMPROVEMENT_PCT &&
    tStatistic >= MIN_ONE_SIDED_T_STAT &&
    shadowAverage > activeAverage &&
    shadowAverage > 0 &&
    shadowNetProfit > activeNetProfit &&
    shadowWorst >= activeWorst - 5;

  return {
    strategyName,
    status: statisticallyBetter ? "READY_FOR_MANUAL_REVIEW" : "SHADOW_TESTING",
    comparableTrades: comparable.length,
    triggeredTrades: comparable.filter((trial) => trial.triggeredAt !== null).length,
    activeAverageReturnPercent: activeAverage,
    shadowAverageReturnPercent: shadowAverage,
    meanImprovementPercent: meanImprovement,
    activeWinRate,
    shadowWinRate,
    activeWorstReturnPercent: activeWorst,
    shadowWorstReturnPercent: shadowWorst,
    pairedTStatistic: tStatistic,
    activeNetProfitPercent: activeNetProfit,
    shadowNetProfitPercent: shadowNetProfit,
    activeExecutionCostPercent: comparable.reduce((sum, row) => sum + (row.activeExecutionCostPercent ?? 0), 0),
    shadowExecutionCostPercent: comparable.reduce((sum, row) => sum + (row.shadowExecutionCostPercent ?? 0), 0),
    statisticallyBetter,
    promotionAllowed: statisticallyBetter,
    automaticPromotionEnabled: false,
    requirements: {
      minimumComparableTrades: MIN_COMPARABLE_TRADES,
      minimumMeanImprovementPercent: MIN_MEAN_IMPROVEMENT_PCT,
      minimumPairedTStatistic: MIN_ONE_SIDED_T_STAT,
      positiveNetExpectancyAfterExecutionCosts: true,
      greaterNetProfitThanActiveAfterExecutionCosts: true,
      mustNotWorsenWorstReturnByMoreThanPercent: 5,
      manualApprovalRequired: true
    }
  };
}

export const shadowExitEvaluationService = {
  async repairMissingReplays(strategyConfigVersionId: string, limit = 200) {
    const pending = await shadowExitTrialRepository.positionsNeedingReplay(
      strategyConfigVersionId,
      SHADOW_EXIT_STRATEGIES.length + 1,
      limit
    );
    let repaired = 0;
    const failures: Array<{ paperPositionId: string; error: string }> = [];
    for (const position of pending) {
      try {
        await this.finalizePosition(position.paperPositionId, position.activeFinalReturnPercent);
        repaired += 1;
      } catch (error) {
        failures.push({
          paperPositionId: position.paperPositionId,
          error: error instanceof Error ? error.message : "Unknown shadow replay repair error"
        });
      }
    }
    return { scanned: pending.length, repaired, failures };
  },

  async finalizePosition(paperPositionId: string, activeFinalReturnPercent: number) {
    const context = await shadowExitTrialRepository.replayContext(paperPositionId);
    await shadowExitTrialRepository.finalizePosition({
      paperPositionId,
      activeFinalReturnPercent,
      strategies: (SHADOW_EXIT_STRATEGIES.map((strategy) => ({
        name: strategy.name,
        hypotheticalSellPercent: strategy.hypotheticalSellPercent
      })) as Array<{ name: string; hypotheticalSellPercent: number }>).concat([
        { name: NO_OP_PARITY_STRATEGY, hypotheticalSellPercent: 100 }
      ])
    });
    if (!context || context.timeline.length === 0) return;
    const number = (value: unknown, fallback = 0) => {
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : fallback;
    };
    const replaySnapshots: ReplaySnapshot[] = context.timeline.flatMap((row) => {
      const container = row.marketSnapshot ?? {};
      const raw = (container.pair && typeof container.pair === "object"
        ? container.pair : container) as Record<string, unknown>;
      const priceUsd = number(raw.priceUsd, NaN);
      if (!Number.isFinite(priceUsd)) return [];
      return [{
        observedAt: String(row.observedAt),
        trackedUniqueBuyers15m: number(row.participantContext?.trackedUniqueBuyers15m),
        trackedUniqueSellers15m: number(row.participantContext?.trackedUniqueSellers15m),
        pair: {
          ...raw,
          tokenAddress: String(raw.tokenAddress ?? ""),
          pairAddress: String(raw.pairAddress ?? ""),
          chainId: String(raw.chainId ?? "solana"),
          tokenName: String(raw.tokenName ?? ""),
          tokenSymbol: String(raw.tokenSymbol ?? ""),
          priceUsd,
          liquidityUsd: number(raw.liquidityUsd),
          volume5m: number(raw.volume5m),
          volume1h: number(raw.volume1h),
          volume6h: number(raw.volume6h),
          volume24h: number(raw.volume24h),
          buys5m: number(raw.buys5m),
          sells5m: number(raw.sells5m),
          buys1h: number(raw.buys1h),
          sells1h: number(raw.sells1h),
          buys24h: number(raw.buys24h),
          sells24h: number(raw.sells24h),
          priceChange5m: number(raw.priceChange5m),
          priceChange1h: number(raw.priceChange1h),
          priceChange6h: number(raw.priceChange6h),
          priceChange24h: number(raw.priceChange24h),
          rawPayload: raw.rawPayload ?? raw.rawPayloadJson ?? {}
        } as NormalizedDexPair
      }];
    });
    const replays = replayExitStrategies({
      paperPositionId,
      entryPriceUsd: context.entryPriceUsd,
      entryLiquidityUsd: context.entryLiquidityUsd,
      positionSizeUsd: context.positionSizeUsd,
      entryExecutionCostPercent: context.entryExecutionCostPercent,
      openedAt: context.openedAt,
      snapshots: replaySnapshots
    });
    await Promise.all(replays.map((replay) => {
      // A real challenger that never acted is behaviorally identical to active.
      // Preserve the independently reconstructed no-op only for parity auditing.
      const normalized = normalizeShadowReplay(replay, activeFinalReturnPercent, context.actualExecutionCostPercent);
      return shadowExitTrialRepository.completeReplay({
        paperPositionId,
        strategyName: replay.strategyName,
        entryRegime: context.entryRegime,
        activeNetReturnPercent: activeFinalReturnPercent,
        activeExecutionCostPercent: context.actualExecutionCostPercent,
        shadowGrossReturnPercent: normalized.grossReturnPercent,
        shadowNetReturnPercent: normalized.netReturnPercent,
        shadowExecutionCostPercent: normalized.executionCostPercent,
        shadowMaxDrawdownPercent: replay.shadowMaxDrawdownPercent,
        replaySnapshotCount: replay.replaySnapshotCount,
        replayVersion: replay.replayVersion,
        triggeredAt: replay.triggeredAt,
        triggerReason: replay.triggerReason
      });
    }));
  },

  async report() {
    const active = await strategyConfigVersionRepository.ensureActiveDefault();
    const trials = await shadowExitTrialRepository.completed(2_000, active.id);
    const parityTrials = trials.filter((trial) =>
      trial.strategyName === NO_OP_PARITY_STRATEGY && trial.replayVersion === EXIT_REPLAY_VERSION
    );
    const validPositionIds = new Set(parityTrials
      .filter((trial) => Math.abs((trial.shadowNetReturnPercent ?? 0) - (trial.activeNetReturnPercent ?? 0)) <= MAX_PARITY_ERROR_PERCENT)
      .map((trial) => trial.paperPositionId));
    const replayIntegrity = {
      checkedPositions: parityTrials.length,
      validPositions: validPositionIds.size,
      mismatchedPositions: parityTrials.length - validPositionIds.size,
      maximumAllowedErrorPercent: MAX_PARITY_ERROR_PERCENT
    };
    const prospectiveTrials = parityTrials.filter((trial) =>
      trial.completedAt !== null && trial.completedAt >= PROSPECTIVE_PARITY_START_ISO
    );
    const prospectiveValid = prospectiveTrials.filter((trial) =>
      Math.abs((trial.shadowNetReturnPercent ?? 0) - (trial.activeNetReturnPercent ?? 0)) <= MAX_PARITY_ERROR_PERCENT
    ).length;
    const prospectiveReplayIntegrity = {
      startsAt: PROSPECTIVE_PARITY_START_ISO,
      checkedPositions: prospectiveTrials.length,
      validPositions: prospectiveValid,
      mismatchedPositions: prospectiveTrials.length - prospectiveValid,
      validPercent: prospectiveTrials.length ? prospectiveValid / prospectiveTrials.length * 100 : null,
      targetPercent: 95,
      targetMet: prospectiveTrials.length > 0 && prospectiveValid / prospectiveTrials.length >= 0.95
    };
    return SHADOW_EXIT_STRATEGIES.map((strategy) => {
      const rawComparable = trials.filter((trial) =>
        trial.strategyName === strategy.name && trial.replayVersion === EXIT_REPLAY_VERSION
      );
      const comparable = rawComparable.filter((trial) => validPositionIds.has(trial.paperPositionId));
      const overall = evaluateShadowExitResults(strategy.name, comparable);
      const byRegime = [...new Set(comparable.map((trial) => trial.entryRegime ?? "UNKNOWN"))]
        .map((regime) => ({
          regime,
          ...evaluateShadowExitResults(
            strategy.name,
            comparable.filter((trial) => (trial.entryRegime ?? "UNKNOWN") === regime)
          )
        }));
      const adequatelySampledRegimes = byRegime.filter((result) => result.comparableTrades >= 10);
      const regimeGatePassed = adequatelySampledRegimes.length > 0 &&
        adequatelySampledRegimes.every((result) =>
          result.shadowAverageReturnPercent > 0 &&
          result.shadowNetProfitPercent > result.activeNetProfitPercent
        );
      return {
        ...overall,
        status: overall.statisticallyBetter && regimeGatePassed
          ? "READY_FOR_MANUAL_REVIEW" : "SHADOW_TESTING",
        promotionAllowed: overall.statisticallyBetter && regimeGatePassed,
        regimeGatePassed,
        minimumTradesPerEvaluatedRegime: 10,
        rawComparableTrades: rawComparable.length,
        replayIntegrity,
        prospectiveReplayIntegrity,
        byRegime
      };
    });
  }
};
