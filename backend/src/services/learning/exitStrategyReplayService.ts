import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";
import { evaluateShadowExits, SHADOW_EXIT_STRATEGIES } from "../paperTrading/adaptiveExitShadowService.js";
import { V5_COMBINED_EXIT_STRATEGY } from "./v5StrategyConstants.js";
import { V7_EXIT_TEMPLATE_VALUES, type V7ExitTemplateName } from "../paperTrading/v7AdaptiveExitPlanService.js";

export type ReplaySnapshot = {
  observedAt: string;
  pair: NormalizedDexPair;
  trackedUniqueBuyers15m?: number;
  trackedUniqueSellers15m?: number;
};

export const NO_OP_PARITY_STRATEGY = "__NO_OP_ACTIVE_PARITY__";
export const EXIT_REPLAY_VERSION = "canonical-position-timeline-v7-adaptive-template-parity";
export const PROSPECTIVE_PARITY_START_ISO = "2026-08-01T06:30:00.000Z";

function exitCostPercent(positionSizeUsd: number, liquidityUsd: number | null, soldFraction: number) {
  const notional = positionSizeUsd * soldFraction;
  const impactPercent = liquidityUsd && liquidityUsd > 0
    ? Math.min(15, notional / liquidityUsd * 100 * 1.5)
    : 15;
  return soldFraction * (0.35 + impactPercent);
}

export function replayExitStrategies(input: {
  paperPositionId: string;
  entryPriceUsd: number;
  entryLiquidityUsd: number | null;
  positionSizeUsd: number;
  entryExecutionCostPercent: number;
  openedAt?: string | null;
  snapshots: ReplaySnapshot[];
}) {
  const snapshots = [...input.snapshots].sort(
    (a, b) => new Date(a.observedAt).getTime() - new Date(b.observedAt).getTime()
  );
  const strategyReplays = SHADOW_EXIT_STRATEGIES.map((definition) => {
    const templateName = definition.name.startsWith("V7_TEMPLATE_")
      ? definition.name.replace("V7_TEMPLATE_", "") as V7ExitTemplateName : null;
    const template = templateName ? V7_EXIT_TEMPLATE_VALUES[templateName] : null;
    let peakReturnPercent = Number.NEGATIVE_INFINITY;
    let remainingFraction = 1;
    let realizedGrossReturnPercent = 0;
    let exitCost = 0;
    let triggeredAt: string | null = null;
    let triggerReason: string | null = null;
    let shadowMaxDrawdownPercent = 0;
    let v5Tp1Taken = false;
    let v5Tp2Taken = false;
    let v5Tp3Taken = false;

    for (const snapshot of snapshots) {
      const currentReturn = ((snapshot.pair.priceUsd ?? input.entryPriceUsd) - input.entryPriceUsd) /
        input.entryPriceUsd * 100;
      shadowMaxDrawdownPercent = Math.min(shadowMaxDrawdownPercent, currentReturn);
      peakReturnPercent = Math.max(peakReturnPercent, currentReturn);
      if (definition.name === V5_COMBINED_EXIT_STRATEGY || template) {
        const takePartial = (fraction: number) => {
          const sold = Math.min(remainingFraction, fraction);
          realizedGrossReturnPercent += currentReturn * sold;
          exitCost += exitCostPercent(input.positionSizeUsd, snapshot.pair.liquidityUsd, sold);
          remainingFraction -= sold;
        };
        const tp1Percent = template ? (template.tp1Multiple - 1) * 100 : 18;
        const tp2Percent = template ? (template.tp2Multiple - 1) * 100 : 50;
        const tp3Percent = template ? (template.tp3Multiple - 1) * 100 : 100;
        if (!v5Tp1Taken && currentReturn >= tp1Percent) {
          takePartial((template?.tp1SellPercent ?? 30) / 100);
          v5Tp1Taken = true;
        }
        if (!v5Tp2Taken && currentReturn >= tp2Percent) {
          takePartial((template?.tp2SellPercent ?? 30) / 100);
          v5Tp2Taken = true;
        }
        if (!v5Tp3Taken && currentReturn >= tp3Percent) {
          takePartial((template?.tp3SellPercent ?? 20) / 100);
          v5Tp3Taken = true;
        }
        if (remainingFraction <= 0) break;
      }
      const evaluated = evaluateShadowExits({
        id: input.paperPositionId,
        tokenAddress: snapshot.pair.tokenAddress,
        averageEntryPriceUsd: input.entryPriceUsd,
        entryLiquidityUsd: input.entryLiquidityUsd,
        initialPositionSizeUsd: input.positionSizeUsd,
        maxGainPercent: peakReturnPercent,
        tp1Hit: v5Tp1Taken,
        openedAt: input.openedAt ?? snapshots[0]?.observedAt ?? null
      }, { ...snapshot.pair, observedAtMs: new Date(snapshot.observedAt).getTime() }, {
        buyClusterCount15m: snapshot.trackedUniqueBuyers15m ?? 0,
        sellClusterCount15m: snapshot.trackedUniqueSellers15m ?? 0
      }, template ? {
        failedBreakoutExitPercent: template.failedBreakoutExitPercent,
        liquidityDeteriorationExitPercent: template.liquidityDeteriorationExitPercent,
        tp1TriggerPercent: (template.tp1Multiple - 1) * 100,
        postTp1TrailingDistancePercent: template.trailingStopDistancePercent,
        postTp1FloorPercent: template.postTp1FloorPercent
      } : {});
      const decision = evaluated.strategies.find((strategy) =>
        strategy.name === (template ? V5_COMBINED_EXIT_STRATEGY : definition.name));
      if (!decision || decision.decision === "HOLD" || remainingFraction <= 0) continue;
      const requestedFraction = decision.decision === "SELL_FULL"
        ? remainingFraction
        : Math.min(remainingFraction, decision.sellPercent / 100);
      realizedGrossReturnPercent += currentReturn * requestedFraction;
      exitCost += exitCostPercent(input.positionSizeUsd, snapshot.pair.liquidityUsd, requestedFraction);
      remainingFraction -= requestedFraction;
      triggeredAt ??= snapshot.observedAt;
      triggerReason ??= decision.reason;
      if (decision.decision === "SELL_FULL") break;
    }

    if (remainingFraction > 0) {
      const finalPair = snapshots.at(-1)?.pair;
      const finalReturn = finalPair?.priceUsd
        ? (finalPair.priceUsd - input.entryPriceUsd) / input.entryPriceUsd * 100
        : 0;
      realizedGrossReturnPercent += finalReturn * remainingFraction;
      exitCost += exitCostPercent(input.positionSizeUsd, finalPair?.liquidityUsd ?? null, remainingFraction);
    }
    const totalExecutionCostPercent = input.entryExecutionCostPercent + exitCost;
    return {
      strategyName: definition.name,
      triggeredAt,
      triggerReason,
      grossReturnPercent: realizedGrossReturnPercent,
      executionCostPercent: totalExecutionCostPercent,
      netReturnPercent: realizedGrossReturnPercent - totalExecutionCostPercent,
      replaySnapshotCount: snapshots.length,
      replayVersion: EXIT_REPLAY_VERSION,
      shadowMaxDrawdownPercent
    };
  });
  const finalPair = snapshots.at(-1)?.pair;
  const finalReturn = finalPair?.priceUsd
    ? (finalPair.priceUsd - input.entryPriceUsd) / input.entryPriceUsd * 100
    : 0;
  const exitCost = exitCostPercent(input.positionSizeUsd, finalPair?.liquidityUsd ?? null, 1);
  const totalExecutionCostPercent = input.entryExecutionCostPercent + exitCost;
  return [...strategyReplays, {
    strategyName: NO_OP_PARITY_STRATEGY,
    triggeredAt: null,
    triggerReason: "No-op parity replay of the terminal persisted timeline snapshot.",
    grossReturnPercent: finalReturn,
    executionCostPercent: totalExecutionCostPercent,
    netReturnPercent: finalReturn - totalExecutionCostPercent,
    replaySnapshotCount: snapshots.length,
    replayVersion: EXIT_REPLAY_VERSION,
    shadowMaxDrawdownPercent: snapshots.reduce((worst, snapshot) => {
      const value = ((snapshot.pair.priceUsd ?? input.entryPriceUsd) - input.entryPriceUsd) /
        input.entryPriceUsd * 100;
      return Math.min(worst, value);
    }, 0)
  }];
}
