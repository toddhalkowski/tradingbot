import { evaluateShadowExits } from "../src/services/paperTrading/adaptiveExitShadowService.js";
import { classifyMarketRegime } from "../src/services/paperTrading/marketRegimeService.js";
import { applyApprovedSellConfig } from "../src/services/paperTrading/paperSellPlanService.js";
import { getPaperTradingConfig } from "../src/config/paperTradingConfig.js";
import { evaluateShadowExitResults, normalizeShadowReplay } from "../src/services/learning/shadowExitEvaluationService.js";
import { EXIT_REPLAY_VERSION, NO_OP_PARITY_STRATEGY, replayExitStrategies } from "../src/services/learning/exitStrategyReplayService.js";

const basePair = {
  chainId: "solana", pairAddress: "pair", tokenAddress: "token", tokenName: "Token", tokenSymbol: "TOK",
  priceUsd: 1.1, liquidityUsd: 50_000, liquidityBase: null, liquidityQuote: null, fdv: 200_000, marketCap: 200_000,
  volume5m: 8_000, volume1h: 50_000, volume6h: 100_000, volume24h: 200_000,
  buys5m: 30, sells5m: 10, buys1h: 100, sells1h: 60, buys24h: 500, sells24h: 400,
  priceChange5m: 12, priceChange1h: 20, priceChange6h: 30, priceChange24h: 40, boostAmount: 0,
  pairCreatedAt: new Date(), rawPayload: {}
};

const breakout = classifyMarketRegime({ pair: basePair, entryLiquidityUsd: 50_000 });
if (breakout.regime !== "BREAKOUT") throw new Error(`Expected BREAKOUT, got ${breakout.regime}`);

const distribution = classifyMarketRegime({
  pair: { ...basePair, priceChange5m: -8, buys5m: 5, sells5m: 20 },
  entryLiquidityUsd: 50_000
});
if (distribution.regime !== "DISTRIBUTION") throw new Error(`Expected DISTRIBUTION, got ${distribution.regime}`);

const shadows = evaluateShadowExits(
  { id: "position", tokenAddress: "token", averageEntryPriceUsd: 1, entryLiquidityUsd: 50_000, maxGainPercent: 25 },
  { ...basePair, priceUsd: 1.1, priceChange5m: -3, buys5m: 8, sells5m: 14 },
  { buyClusterCount15m: 0, sellClusterCount15m: 0 }
);
if (!shadows.strategies.some((item) => item.name === "TIGHT_TRAIL_12_7" && item.decision === "SELL_FULL")) {
  throw new Error("Tighter trailing shadow strategy did not detect a large peak giveback.");
}
if (!shadows.strategies.some((item) => item.name === "EARLY_PARTIAL_12" && item.decision === "HOLD")) {
  throw new Error("Early partial strategy should not trigger below +12%.");
}
const softDeterioration = evaluateShadowExits(
  { id: "losing-position", tokenAddress: "token", averageEntryPriceUsd: 1, entryLiquidityUsd: 50_000, maxGainPercent: 2 },
  { ...basePair, priceUsd: 0.9, priceChange5m: -8, buys5m: 5, sells5m: 20, volume5m: 1_000 },
  { buyClusterCount15m: 0, sellClusterCount15m: 0 }
);
if (!softDeterioration.strategies.some((item) => item.name === "SOFT_DETERIORATION" && item.decision === "SELL_FULL")) {
  throw new Error("Soft deterioration strategy did not detect a developing loss with distribution.");
}

const environmentConfig = getPaperTradingConfig();
const unapproved = applyApprovedSellConfig(environmentConfig, {
  source: "learning_shadow", status: "SHADOW_TESTING",
  configJson: { paperTrading: { trailingStopDistancePercent: 8 } }
});
if (unapproved.trailingStopDistancePercent !== environmentConfig.trailingStopDistancePercent) {
  throw new Error("Unapproved shadow config changed the active sell plan.");
}
const approved = applyApprovedSellConfig(environmentConfig, {
  source: "learning_shadow", status: "ACTIVE",
  configJson: { paperTrading: { trailingStopDistancePercent: 28, stopLossPercent: -2 } }
});
if (approved.trailingStopDistancePercent !== 28) throw new Error("Approved trailing distance was not applied.");
if (approved.stopLossPercent !== environmentConfig.stopLossPercent) throw new Error("Learning changed a non-allowlisted hard stop.");

const strongTrial = (index: number) => ({
  triggeredAt: new Date().toISOString(),
  activeFinalReturnPercent: index % 2 === 0 ? 1 : -4,
  shadowFinalReturnPercent: index % 2 === 0 ? 6 : 1,
  improvementPercent: 5
});
if (evaluateShadowExitResults("TEST", Array.from({ length: 24 }, (_, index) => strongTrial(index))).promotionAllowed) {
  throw new Error("A shadow exit was promotable before the 25-trade minimum.");
}
if (!evaluateShadowExitResults("TEST", Array.from({ length: 30 }, (_, index) => strongTrial(index))).promotionAllowed) {
  throw new Error("A statistically stronger paired shadow result was not marked ready for manual review.");
}
const weakTrials = Array.from({ length: 30 }, (_, index) => ({
  ...strongTrial(index),
  shadowFinalReturnPercent: (index % 2 === 0 ? 1 : -4) + 0.5,
  improvementPercent: 0.5
}));
if (evaluateShadowExitResults("TEST", weakTrials).promotionAllowed) {
  throw new Error("A negligible shadow improvement incorrectly passed the promotion gate.");
}

const replayTimeline = [
  { observedAt: "2026-01-01T00:01:00.000Z", pair: { ...basePair, priceUsd: 1.13 } },
  { observedAt: "2026-01-01T00:02:00.000Z", pair: { ...basePair, priceUsd: 1.24 } },
  { observedAt: "2026-01-01T00:03:00.000Z", pair: { ...basePair, priceUsd: 1.14, priceChange5m: -4 } },
  { observedAt: "2026-01-01T00:04:00.000Z", pair: { ...basePair, priceUsd: 0.98, priceChange5m: -8, buys5m: 4, sells5m: 20 } }
];
const firstReplay = replayExitStrategies({
  paperPositionId: "position",
  entryPriceUsd: 1,
  entryLiquidityUsd: 50_000,
  positionSizeUsd: 20,
  entryExecutionCostPercent: 0.5,
  snapshots: replayTimeline
});
const secondReplay = replayExitStrategies({
  paperPositionId: "position",
  entryPriceUsd: 1,
  entryLiquidityUsd: 50_000,
  positionSizeUsd: 20,
  entryExecutionCostPercent: 0.5,
  snapshots: [...replayTimeline].reverse()
});
if (JSON.stringify(firstReplay) !== JSON.stringify(secondReplay)) {
  throw new Error("Exit strategies did not receive a deterministic identical chronological timeline.");
}
if (firstReplay.some((result) => result.netReturnPercent >= result.grossReturnPercent)) {
  throw new Error("Replay promotion data did not deduct modeled execution costs.");
}
const noOp = firstReplay.find((result) => result.strategyName === NO_OP_PARITY_STRATEGY);
if (!noOp || noOp.triggeredAt !== null || noOp.replayVersion !== EXIT_REPLAY_VERSION) {
  throw new Error("No-op exit parity control was not included in the canonical replay.");
}
const inactiveChallenger = normalizeShadowReplay({
  strategyName: "SOFT_DETERIORATION",
  triggeredAt: null,
  grossReturnPercent: 12,
  netReturnPercent: 9,
  executionCostPercent: 3
}, -4, 1);
if (inactiveChallenger.netReturnPercent !== -4 || inactiveChallenger.grossReturnPercent !== -3) {
  throw new Error("A no-trigger challenger was allowed to manufacture an improvement.");
}
const parityControl = normalizeShadowReplay(noOp, -4, 1);
if (parityControl.netReturnPercent !== -4 || parityControl.grossReturnPercent !== -3) {
  throw new Error("The fill-backed parity control did not reproduce the active result.");
}

console.log("Adaptive exit learning checks OK.");
