import { fixturePair } from "./test-buy-fixtures.js";
import type { MarketIntelligence } from "../src/services/buyStrategy/marketIntelligenceService.js";
import { evaluateAdaptiveBreakoutV5, resolveV5LiquidityControlDecision, resolveV5RebuyState, v5UncertaintyCap } from "../src/services/learning/v5StrategyChallengerService.js";
import { V5_COMBINED_EXIT_STRATEGY, V5_DECISION_SCHEMA_VERSION, V5_PAPER_ACCOUNT_NAME, V5_RELEASE_KEY } from "../src/services/learning/v5StrategyConstants.js";
import { formatPaperBuyFilled, formatPaperSellFilled, resolvePaperNotificationStrategyLabel } from "../src/services/paperTrading/paperTradeNotificationService.js";
import { evaluateShadowExits } from "../src/services/paperTrading/adaptiveExitShadowService.js";
import { replayExitStrategies } from "../src/services/learning/exitStrategyReplayService.js";
import { resolveLanePositionSize } from "../src/services/paperTrading/paperBuyExecutionService.js";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const intelligence: MarketIntelligence = {
  regime: "BREAKOUT",
  sampleCount: 4,
  priceTrendPercent: 6,
  volumeAcceleration: 1.15,
  volumeRetentionRatio: 0.86,
  buyPressureChange: 0.01,
  positiveBuyPressureObservations: 4,
  breakoutPersistenceObservations: 4,
  recentWindowSampleCount: 4,
  recentObservationSpanMinutes: 9,
  confirmationObservationCount: 4,
  confirmationSpanMinutes: 9,
  recentBreakoutObservations: 4,
  recentPositiveBuyPressureObservations: 4,
  recentLiquidityChangePercent: 3,
  recentVolumeRetentionRatio: 0.86,
  recentPriceChangePercent: 6,
  distanceFromRecentHighPercent: -4,
  priceAcceleration: 0.8,
  liquidityChangePercent: 4,
  buyPressure: 0.68,
  impliedAverageTradeUsd: 110,
  flowQuality: "healthy",
  marketBreadth: "risk_on",
  solRegime: "RISK_ON",
  solPriceChange5m: 1,
  solPriceChange1h: 2,
  memeMarketRegime: "RISK_ON",
  actualUniqueParticipants5m: null,
  trackedUniqueBuyers15m: 0,
  trackedUniqueSellers15m: 0,
  holderChange: null,
  holderFlow: "UNKNOWN",
  confidencePercent: 80,
  scoreAdjustment: 15,
  recognizedDynamicSetup: true
};
const pair = fixturePair({
  marketCap: 120_000,
  liquidityUsd: 30_000,
  buys5m: 28,
  sells5m: 10,
  priceChange5m: 12,
  volume5m: 15_000,
  observedAtMs: Date.now()
});
const safeRisk = {
  creatorRisk: "LOW",
  connectedWalletRisk: "LOW",
  rebuyBlockReason: null,
  recentLossCount24h: 0
} as const;

const uncertaintyCapped = v5UncertaintyCap({
  requestedPositionUsd: 15,
  risk: { ...safeRisk, creatorRisk: "UNKNOWN", connectedWalletRisk: "UNKNOWN" } as never,
  intelligence
});
assert(uncertaintyCapped.applied && uncertaintyCapped.positionUsd === 5,
  "V5 must cap uncertain ownership or participant evidence at $5.");
const fullyMeasured = v5UncertaintyCap({
  requestedPositionUsd: 15,
  risk: safeRisk as never,
  intelligence: { ...intelligence, actualUniqueParticipants5m: 12 }
});
assert(!fullyMeasured.applied && fullyMeasured.positionUsd === 15,
  "V5 may retain normal sizing only when ownership and participant evidence are measured.");
assert(resolveV5RebuyState({ collapsedPairCount: 1, recentLossCount24h: 0, recentStopLossCount6h: 0, recentSellCount: 0 }) === "LIQUIDITY_COLLAPSE_PAIR",
  "A collapsed pair must be permanently blocked.");
assert(resolveV5RebuyState({ collapsedPairCount: 0, recentLossCount24h: 2, recentStopLossCount6h: 0, recentSellCount: 0 }) === "TWO_LOSSES_24H",
  "Two V5 losses must block V5 independently of V3 history.");
assert(V5_RELEASE_KEY.includes("v7-adaptive-exit") && V5_DECISION_SCHEMA_VERSION.includes("v7-adaptive-exit"),
  "The adaptive-exit cohort must use a new prospective V7 identity.");
assert(V5_PAPER_ACCOUNT_NAME.toLowerCase().includes("v7"), "V7 must use an independent $250 paper ledger.");
const v7NotificationLabel = resolvePaperNotificationStrategyLabel({
  strategyLane: "V5", releaseKey: V5_RELEASE_KEY, paperAccountName: V5_PAPER_ACCOUNT_NAME
});
assert(v7NotificationLabel === "V7", "V7 fills must be labeled V7 rather than the internal V5 lane.");
assert(formatPaperBuyFilled({
  strategyLane: "V5", strategyVersionLabel: v7NotificationLabel,
  tokenAddress: "mint", sizeUsd: 5, fillPriceUsd: 0.001, tokenAmount: 5000,
  stopLossPercent: -20, tp1Multiple: 1.18, tp1SellPercent: 30,
  tp2Multiple: 1.5, tp2SellPercent: 30, tp3Multiple: 2, tp3SellPercent: 30, moonbagPercent: 10
}).includes("*V7*"), "V7 buy-fill Telegram text must visibly identify V7.");
assert(formatPaperSellFilled({
  strategyLane: "V5", strategyVersionLabel: v7NotificationLabel,
  reason: "TAKE_PROFIT_1", soldPercent: 30, fillPriceUsd: 0.0012,
  realizedPnlUsd: 0.5, realizedPnlPercent: 10, remainingPercent: 70,
  entryPriceUsd: 0.001, currentPriceUsd: 0.0012, maxGainPercent: 20
}).includes("*V7*"), "V7 sell-fill Telegram text must visibly identify V7.");
const unknownLiquidity = resolveV5LiquidityControlDecision({
  preliminaryPassed: true, status: "UNKNOWN", positionUsd: 20, uncertaintyPositionUsd: 20, failed: []
});
assert(unknownLiquidity.passed && unknownLiquidity.positionUsd === 5 && unknownLiquidity.uncertaintyApplied,
  "Unknown liquidity-control evidence must remain eligible only at the $5 cap.");
const failedLiquidity = resolveV5LiquidityControlDecision({
  preliminaryPassed: true, status: "CONFIRMED_FAILURE", positionUsd: 20, uncertaintyPositionUsd: 20, failed: []
});
assert(!failedLiquidity.passed && failedLiquidity.failed.includes("confirmedLiquidityControlPassed"),
  "A confirmed liquidity-control failure must reject the V7 paper entry.");

assert(resolveLanePositionSize({
  lane: "V5",
  scoreSizedPosition: 15,
  suggestedPositionUsd: 5,
  minPositionUsd: 5,
  maxPositionUsd: 20
}) === 5, "V5 execution must not enlarge its liquidity-adjusted position recommendation.");
assert(resolveLanePositionSize({
  lane: "V3",
  scoreSizedPosition: 15,
  suggestedPositionUsd: 5,
  minPositionUsd: 5,
  maxPositionUsd: 20
}) === 15, "V3 score-based sizing must remain unchanged.");

const qualified = evaluateAdaptiveBreakoutV5({
  pair,
  intelligence,
  setupType: "MARKET_BREAKOUT",
  risk: safeRisk as never,
  requestedPositionUsd: 20
});
assert(qualified.passed, "A persistent, non-exhausted breakout should pass V5 without requiring Helius data.");
assert(qualified.policyNotes.realTradingEnabled === false, "V5 must remain paper-only.");
const compressedConfirmation = evaluateAdaptiveBreakoutV5({
  pair,
  intelligence: { ...intelligence, recentObservationSpanMinutes: 3 },
  setupType: "MARKET_BREAKOUT",
  risk: safeRisk as never,
  requestedPositionUsd: 20
});
assert(!compressedConfirmation.passed &&
  compressedConfirmation.pendingReasons.includes("awaitingMinimumConfirmationSpan"),
"V7 must not treat four observations compressed into three minutes as persistent confirmation.");

assert(evaluateAdaptiveBreakoutV5({
  pair,
  intelligence: { ...intelligence, distanceFromRecentHighPercent: 0 },
  setupType: "MARKET_BREAKOUT",
  risk: safeRisk as never,
  requestedPositionUsd: 20
}).passed, "A controlled persistent breakout at its current high must not be rejected as chasing.");

assert(evaluateAdaptiveBreakoutV5({
  pair,
  intelligence: { ...intelligence, flowQuality: "mixed" },
  setupType: "MARKET_BREAKOUT",
  risk: safeRisk as never,
  requestedPositionUsd: 20
}).passed, "Mixed average trade size must not override strong persistent buy pressure.");

assert(!evaluateAdaptiveBreakoutV5({
  pair,
  intelligence: { ...intelligence, flowQuality: "suspicious" },
  setupType: "MARKET_BREAKOUT",
  risk: safeRisk as never,
  requestedPositionUsd: 20
}).passed, "Explicitly suspicious one-sided flow must remain rejected.");

assert(evaluateAdaptiveBreakoutV5({
  pair,
  intelligence,
  setupType: "NONE",
  risk: safeRisk as never,
  requestedPositionUsd: 10
}).passed, "V5 must independently recognize a persistent four-snapshot breakout even when V3 classifies no setup.");

assert(!evaluateAdaptiveBreakoutV5({
  pair,
  intelligence: { ...intelligence, recentPriceChangePercent: 18, distanceFromRecentHighPercent: -1 },
  setupType: "MARKET_BREAKOUT",
  risk: safeRisk as never
}).passed, "V5 must reject a chasing entry near the recent high.");

assert(!evaluateAdaptiveBreakoutV5({
  pair: { ...pair, priceChange5m: 31 },
  intelligence,
  setupType: "MARKET_BREAKOUT",
  risk: safeRisk as never
}).passed, "V5 must reject late or exhausted five-minute movement.");

assert(!evaluateAdaptiveBreakoutV5({
  pair,
  intelligence: { ...intelligence, volumeRetentionRatio: 0.5, recentVolumeRetentionRatio: 0.5, priceAcceleration: -4 },
  setupType: "MARKET_BREAKOUT",
  risk: safeRisk as never
}).passed, "V5 must reject fading volume and sharp deceleration.");

assert(!evaluateAdaptiveBreakoutV5({
  pair,
  intelligence,
  setupType: "MARKET_BREAKOUT",
  risk: { ...safeRisk, recentLossCount24h: 1 } as never
}).passed, "V5 must reject a token with a recent strategy loss.");

const failedBreakout = evaluateShadowExits({
  id: "position",
  tokenAddress: "token",
  averageEntryPriceUsd: 1,
  entryLiquidityUsd: 30_000,
  initialPositionSizeUsd: 10,
  maxGainPercent: 3
}, {
  ...pair,
  priceUsd: 0.89,
  priceChange5m: -6,
  buys5m: 5,
  sells5m: 20,
  volume5m: 500,
  liquidityUsd: 27_000
}, { buyClusterCount15m: 0, sellClusterCount15m: 0 });
assert(failedBreakout.strategies.some((strategy) =>
  strategy.name === V5_COMBINED_EXIT_STRATEGY && strategy.decision === "SELL_FULL"
), "V5 combined exit must trigger near -10% when multiple deterioration signals agree.");

const healthyPullback = evaluateShadowExits({
  id: "position",
  tokenAddress: "token",
  averageEntryPriceUsd: 1,
  entryLiquidityUsd: 30_000,
  initialPositionSizeUsd: 10,
  maxGainPercent: 3
}, {
  ...pair,
  priceUsd: 0.93,
  priceChange5m: -1,
  buys5m: 18,
  sells5m: 10,
  volume5m: 4_000,
  liquidityUsd: 30_500
}, { buyClusterCount15m: 0, sellClusterCount15m: 0 });
assert(healthyPullback.strategies.some((strategy) =>
  strategy.name === V5_COMBINED_EXIT_STRATEGY && strategy.decision === "HOLD"
), "V5 must not turn an ordinary -7% pullback into an automatic exit.");

const postTp1Floor = evaluateShadowExits({
  id: "post-tp1-floor",
  tokenAddress: "token",
  averageEntryPriceUsd: 1,
  entryLiquidityUsd: 30_000,
  initialPositionSizeUsd: 10,
  maxGainPercent: 24,
  tp1Hit: true
}, {
  ...pair,
  priceUsd: 0.96,
  priceChange5m: -2,
  buys5m: 15,
  sells5m: 12,
  volume5m: 10_000,
  liquidityUsd: 30_000
}, { buyClusterCount15m: 0, sellClusterCount15m: 0 });
assert(postTp1Floor.strategies.some((strategy) =>
  strategy.name === V5_COMBINED_EXIT_STRATEGY && strategy.decision === "SELL_FULL"
), "V7 must close the remainder at its true-cost protection floor after TP1 fills.");

const postTp1Progress = evaluateShadowExits({
  id: "post-tp1-progress",
  tokenAddress: "token",
  averageEntryPriceUsd: 1,
  entryLiquidityUsd: 30_000,
  initialPositionSizeUsd: 10,
  maxGainPercent: 24,
  tp1Hit: true
}, { ...pair, priceUsd: 1.22, liquidityUsd: 30_000 }, { buyClusterCount15m: 0, sellClusterCount15m: 0 });
assert(postTp1Progress.strategies.some((strategy) =>
  strategy.name === V5_COMBINED_EXIT_STRATEGY && strategy.decision === "HOLD"
), "V5 must retain the remainder while price remains above TP1 and continues toward TP2.");

const earlyFailedBreakout = evaluateShadowExits({
  id: "early-failure",
  tokenAddress: "token",
  averageEntryPriceUsd: 1,
  entryLiquidityUsd: 30_000,
  initialPositionSizeUsd: 10,
  maxGainPercent: 2,
  openedAt: "2026-08-06T00:00:00.000Z"
}, {
  ...pair,
  observedAtMs: new Date("2026-08-06T00:04:00.000Z").getTime(),
  priceUsd: 1.01,
  priceChange5m: -4,
  buys5m: 5,
  sells5m: 15,
  volume5m: 500,
  liquidityUsd: 28_500
}, { buyClusterCount15m: 0, sellClusterCount15m: 0 });
assert(earlyFailedBreakout.strategies.some((strategy) =>
  strategy.name === V5_COMBINED_EXIT_STRATEGY && strategy.decision === "SELL_FULL"
), "V5 must shadow-exit a stalled 3–5 minute breakout when multiple deterioration signals agree.");

const replay = replayExitStrategies({
  paperPositionId: "position",
  entryPriceUsd: 1,
  entryLiquidityUsd: 30_000,
  positionSizeUsd: 10,
  entryExecutionCostPercent: 0.5,
  openedAt: "2026-08-05T00:00:00.000Z",
  snapshots: [
    { observedAt: "2026-08-05T00:01:00.000Z", pair: { ...pair, priceUsd: 1.04 } },
    { observedAt: "2026-08-05T00:02:00.000Z", pair: { ...pair, priceUsd: 0.89, priceChange5m: -6, buys5m: 5, sells5m: 20, volume5m: 500, liquidityUsd: 27_000 } },
    { observedAt: "2026-08-05T00:03:00.000Z", pair: { ...pair, priceUsd: 0.72, priceChange5m: -15, liquidityUsd: 20_000 } }
  ]
}).find((result) => result.strategyName === V5_COMBINED_EXIT_STRATEGY);
assert(replay?.triggeredAt === "2026-08-05T00:02:00.000Z", "V5 replay must exit at the first qualifying snapshot.");
assert((replay?.shadowMaxDrawdownPercent ?? -100) > -20, "V5 replay must measure drawdown only through its earlier exit.");

const postTp1Replay = replayExitStrategies({
  paperPositionId: "tp1-position",
  entryPriceUsd: 1,
  entryLiquidityUsd: 30_000,
  positionSizeUsd: 10,
  entryExecutionCostPercent: 0.5,
  openedAt: "2026-08-05T01:00:00.000Z",
  snapshots: [
    { observedAt: "2026-08-05T01:01:00.000Z", pair: { ...pair, priceUsd: 1.3 } },
    { observedAt: "2026-08-05T01:02:00.000Z", pair: { ...pair, priceUsd: 1.1, priceChange5m: -5 } }
  ]
}).find((result) => result.strategyName === V5_COMBINED_EXIT_STRATEGY);
assert(
  (postTp1Replay?.grossReturnPercent ?? 0) >= 15,
  "V5 replay must preserve the earlier 30% partial before evaluating the remaining position."
);

console.log("V5 strategy challenger checks passed.");
