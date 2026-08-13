import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";
import { paperTradeEventRepository } from "../../db/repositories/paperTradeEventRepository.js";
import { percentChange } from "./paperPnlService.js";
import { classifyMarketRegime } from "./marketRegimeService.js";
import { shadowExitTrialRepository } from "../../db/repositories/shadowExitTrialRepository.js";
import { V5_COMBINED_EXIT_STRATEGY } from "../learning/v5StrategyConstants.js";

type PositionForShadow = {
  id: string;
  tokenAddress: string;
  averageEntryPriceUsd: number;
  entryLiquidityUsd?: number | null;
  maxGainPercent: number;
  tp1Hit?: boolean;
  initialPositionSizeUsd?: number | null;
  openedAt?: string | null;
};

type Cohort = { buyClusterCount15m: number; sellClusterCount15m: number };
const lastPersistedByPosition = new Map<string, { at: number; regime: string }>();
const CHECKPOINT_INTERVAL_MS = 5 * 60_000;

function shadowExit(name: string, shouldExit: boolean, reason: string, returnPct: number) {
  return { name, decision: shouldExit ? "SELL_FULL" : "HOLD", reason, hypotheticalReturnPct: shouldExit ? returnPct : null, sellPercent: 100 };
}

export const SHADOW_EXIT_STRATEGIES = [
  { name: "EARLY_PARTIAL_12", hypotheticalSellPercent: 25 },
  { name: "EARLY_PARTIAL_20", hypotheticalSellPercent: 33 },
  { name: "TIGHT_TRAIL_12_7", hypotheticalSellPercent: 100 },
  { name: "TIGHT_TRAIL_20_10", hypotheticalSellPercent: 100 },
  { name: "SOFT_DETERIORATION", hypotheticalSellPercent: 100 },
  { name: "PROFIT_REGIME_REVERSAL", hypotheticalSellPercent: 100 },
  { name: "LIQUIDITY_DETERIORATION", hypotheticalSellPercent: 100 },
  { name: "WALLET_DISTRIBUTION", hypotheticalSellPercent: 100 },
  { name: "V4_FAILED_BREAKOUT_10", hypotheticalSellPercent: 100 },
  { name: "V4_FAILED_BREAKOUT_15", hypotheticalSellPercent: 100 },
  { name: "V4_POST_TP1_TRAIL_8", hypotheticalSellPercent: 100 },
  { name: "V4_POST_TP1_TRAIL_10", hypotheticalSellPercent: 100 },
  { name: "V4_POST_TP1_FLOOR_4", hypotheticalSellPercent: 100 },
  { name: "V4_MOMENTUM_REVERSAL_PARTIAL", hypotheticalSellPercent: 30 },
  { name: "V4_IMMEDIATE_LIQUIDITY_EXIT", hypotheticalSellPercent: 100 },
  { name: V5_COMBINED_EXIT_STRATEGY, hypotheticalSellPercent: 100 }
  ,{ name: "V7_TEMPLATE_DEFENSIVE", hypotheticalSellPercent: 100 }
  ,{ name: "V7_TEMPLATE_STANDARD", hypotheticalSellPercent: 100 }
  ,{ name: "V7_TEMPLATE_STRONG_TREND", hypotheticalSellPercent: 100 }
] as const;

export type AdaptiveExitExecutionPolicy = {
  failedBreakoutExitPercent?: number;
  liquidityDeteriorationExitPercent?: number;
  tp1TriggerPercent?: number;
  postTp1TrailingDistancePercent?: number;
  postTp1FloorPercent?: number;
};

export function evaluateShadowExits(position: PositionForShadow, pair: NormalizedDexPair, cohort: Cohort, policy: AdaptiveExitExecutionPolicy = {}) {
  const returnPct = percentChange(pair.priceUsd ?? 0, position.averageEntryPriceUsd);
  const gainGiveback = Math.max(0, position.maxGainPercent - returnPct);
  const assessment = classifyMarketRegime({
    pair,
    entryLiquidityUsd: position.entryLiquidityUsd,
    smartWalletBuys15m: cohort.buyClusterCount15m,
    smartWalletSells15m: cohort.sellClusterCount15m
  });
  const failedBreakoutSignals = [
    returnPct < 0,
    assessment.metrics.buySellRatio5m < 0.8,
    assessment.metrics.volumeVelocity < 0.7,
    assessment.metrics.liquidityChangeFromEntryPct <= -5,
    pair.priceChange5m <= -5
  ].filter(Boolean).length;
  const postTp1 = position.maxGainPercent >= 25;
  const postTp1MomentumReversal =
    postTp1 &&
    ["WEAKENING_MOMENTUM", "DISTRIBUTION"].includes(assessment.regime) &&
    assessment.metrics.buySellRatio5m < 0.9;
  const v5DeteriorationSignals = [
    assessment.metrics.buySellRatio5m < 0.85,
    assessment.metrics.volumeVelocity < 0.75,
    assessment.metrics.liquidityChangeFromEntryPct <= -3,
    pair.priceChange5m <= -4
  ].filter(Boolean).length;
  const minutesSinceEntry = position.openedAt
    ? Math.max(0, ((pair.observedAtMs ?? Date.now()) - new Date(position.openedAt).getTime()) / 60_000)
    : null;
  const v5EarlyFailedBreakout =
    minutesSinceEntry !== null &&
    minutesSinceEntry >= 3 && minutesSinceEntry <= 7 &&
    returnPct < 5 &&
    v5DeteriorationSignals >= 2;
  const failedBreakoutExitPercent = policy.failedBreakoutExitPercent ?? -10;
  const liquidityDeteriorationExitPercent = policy.liquidityDeteriorationExitPercent ?? -8;
  const tp1TriggerPercent = policy.tp1TriggerPercent ?? 18;
  const postTp1TrailingDistancePercent = policy.postTp1TrailingDistancePercent ?? 10;
  const postTp1FloorPercent = policy.postTp1FloorPercent ?? -4;
  const v5FailedBreakout = returnPct <= failedBreakoutExitPercent && v5DeteriorationSignals >= 2;
  const v5LiquidityEmergency =
    assessment.metrics.liquidityChangeFromEntryPct <= liquidityDeteriorationExitPercent ||
    (pair.liquidityUsd ?? 0) < Math.max(10_000, (position.initialPositionSizeUsd ?? 5) * 1_000);
  const v5Tp1ProfitFloor = position.tp1Hit === true && returnPct <= postTp1FloorPercent;
  const v5PostPartialProtection = position.maxGainPercent >= tp1TriggerPercent && (
    v5Tp1ProfitFloor ||
    gainGiveback >= postTp1TrailingDistancePercent ||
    returnPct <= postTp1FloorPercent ||
    assessment.metrics.liquidityChangeFromEntryPct <= -5
  );

  return {
    assessment,
    returnPct,
    gainGiveback,
    strategies: [
      {
        name: "EARLY_PARTIAL_12",
        decision: returnPct >= 12 ? "SELL_PARTIAL" : "HOLD",
        reason: "Take a paper-only 25% partial after the position reaches +12%.",
        hypotheticalReturnPct: returnPct >= 12 ? returnPct : null,
        sellPercent: 25
      },
      {
        name: "EARLY_PARTIAL_20",
        decision: returnPct >= 20 ? "SELL_PARTIAL" : "HOLD",
        reason: "Take a paper-only 33% partial after the position reaches +20%.",
        hypotheticalReturnPct: returnPct >= 20 ? returnPct : null,
        sellPercent: 33
      },
      shadowExit(
        "TIGHT_TRAIL_12_7",
        position.maxGainPercent >= 12 && gainGiveback >= 7,
        "Exit after a 7-point giveback from a 12%+ peak.",
        returnPct
      ),
      shadowExit(
        "TIGHT_TRAIL_20_10",
        position.maxGainPercent >= 20 && gainGiveback >= 10,
        "Exit after a 10-point giveback from a 20%+ peak.",
        returnPct
      ),
      shadowExit(
        "SOFT_DETERIORATION",
        returnPct <= -8 &&
          (
            ["WEAKENING_MOMENTUM", "DISTRIBUTION", "LIQUIDITY_CRISIS"].includes(assessment.regime) ||
            (
              assessment.metrics.buySellRatio5m < 0.7 &&
              pair.priceChange5m < -3 &&
              assessment.metrics.volumeVelocity < 0.8
            )
          ),
        "Limit a developing loss when price, participation, or liquidity deteriorates together.",
        returnPct
      ),
      shadowExit(
        "PROFIT_REGIME_REVERSAL",
        returnPct > 3 && ["WEAKENING_MOMENTUM", "DISTRIBUTION"].includes(assessment.regime),
        `Protect a profitable position when the market changes to ${assessment.regime}.`,
        returnPct
      ),
      shadowExit(
        "LIQUIDITY_DETERIORATION",
        assessment.metrics.liquidityChangeFromEntryPct <= -10,
        "Exit when executable liquidity has deteriorated at least 10% from entry.",
        returnPct
      ),
      shadowExit(
        "WALLET_DISTRIBUTION",
        cohort.sellClusterCount15m >= 2 &&
          cohort.sellClusterCount15m > cohort.buyClusterCount15m,
        "Exit when tracked-wallet selling exceeds buying across multiple independent wallets.",
        returnPct
      ),
      shadowExit(
        "V4_FAILED_BREAKOUT_10",
        returnPct <= -10 && failedBreakoutSignals >= 3,
        `Exit a failed breakout near -10% after ${failedBreakoutSignals} deterioration signals agree.`,
        returnPct
      ),
      shadowExit(
        "V4_FAILED_BREAKOUT_15",
        returnPct <= -15 && failedBreakoutSignals >= 3,
        `Exit a failed breakout near -15% after ${failedBreakoutSignals} deterioration signals agree.`,
        returnPct
      ),
      shadowExit(
        "V4_POST_TP1_TRAIL_8",
        postTp1 && gainGiveback >= 8,
        "Protect the post-TP1 remainder after an 8-point peak giveback.",
        returnPct
      ),
      shadowExit(
        "V4_POST_TP1_TRAIL_10",
        postTp1 && gainGiveback >= 10,
        "Protect the post-TP1 remainder after a 10-point peak giveback.",
        returnPct
      ),
      shadowExit(
        "V4_POST_TP1_FLOOR_4",
        postTp1 && returnPct <= -4,
        "Close the post-TP1 remainder at the -4% true-cost protection floor.",
        returnPct
      ),
      {
        name: "V4_MOMENTUM_REVERSAL_PARTIAL",
        decision: postTp1MomentumReversal ? "SELL_PARTIAL" : "HOLD",
        reason: "Take an earlier 30% second partial when momentum reverses after TP1.",
        hypotheticalReturnPct: postTp1MomentumReversal ? returnPct : null,
        sellPercent: 30
      },
      shadowExit(
        "V4_IMMEDIATE_LIQUIDITY_EXIT",
        assessment.metrics.liquidityChangeFromEntryPct <= -5 &&
          assessment.metrics.liquidityChangeFromEntryPct > -40,
        "Exit immediately when executable liquidity starts deteriorating after entry.",
        returnPct
      ),
      shadowExit(
        V5_COMBINED_EXIT_STRATEGY,
        v5LiquidityEmergency || v5PostPartialProtection || v5EarlyFailedBreakout || v5FailedBreakout,
        v5LiquidityEmergency
          ? "V5 emergency exit: executable liquidity no longer safely supports the position."
          : v5PostPartialProtection
            ? v5Tp1ProfitFloor
              ? `V5 TP1 profit floor: the post-TP1 remainder returned to ${returnPct.toFixed(1)}%, so the remaining position is closing.`
              : "V5 profit protection: post-partial gain giveback, protective floor, or liquidity deterioration triggered."
            : v5EarlyFailedBreakout
              ? `V5 3–5 minute failed-breakout exit: return was ${returnPct.toFixed(1)}% and ${v5DeteriorationSignals} deterioration signals agreed.`
              : `V5 failed-breakout exit near ${returnPct.toFixed(1)}% after ${v5DeteriorationSignals} deterioration signals agreed.`,
        returnPct
      )
    ]
  };
}

export const adaptiveExitShadowService = {
  async observe(position: PositionForShadow, pair: NormalizedDexPair, cohort: Cohort) {
    const shadow = evaluateShadowExits(position, pair, cohort);
    for (const strategy of shadow.strategies) {
      if (strategy.decision === "HOLD" || strategy.hypotheticalReturnPct === null || !pair.priceUsd) continue;
      await shadowExitTrialRepository.trigger({
        paperPositionId: position.id,
        strategyName: strategy.name,
        triggerPriceUsd: pair.priceUsd,
        triggerReturnPercent: strategy.hypotheticalReturnPct,
        hypotheticalSellPercent: strategy.sellPercent,
        triggerReason: strategy.reason,
        metadataJson: {
          paperOnly: true,
          marketRegime: shadow.assessment,
          maxGainPercent: position.maxGainPercent,
          gainGiveback: shadow.gainGiveback
        }
      });
    }
    const now = Date.now();
    const last = lastPersistedByPosition.get(position.id);
    const regimeChanged = Boolean(last && last.regime !== shadow.assessment.regime);
    if (last && !regimeChanged && now - last.at < CHECKPOINT_INTERVAL_MS) return null;

    lastPersistedByPosition.set(position.id, { at: now, regime: shadow.assessment.regime });
    return paperTradeEventRepository.create({
      paperPositionId: position.id,
      eventType: "MARKET_CONTEXT_SNAPSHOT",
      title: `Market regime: ${shadow.assessment.regime}`,
      message: shadow.assessment.reasons.join(" "),
      priceUsd: pair.priceUsd,
      pnlPercent: shadow.returnPct,
      metadataJson: {
        paperOnly: true,
        marketRegime: shadow.assessment,
        shadowStrategies: shadow.strategies,
        market: {
          liquidityUsd: pair.liquidityUsd,
          volume5m: pair.volume5m,
          volume1h: pair.volume1h,
          buys5m: pair.buys5m,
          sells5m: pair.sells5m,
          buys1h: pair.buys1h,
          sells1h: pair.sells1h,
          priceChange5m: pair.priceChange5m,
          priceChange1h: pair.priceChange1h
        }
      }
    });
  }
};
