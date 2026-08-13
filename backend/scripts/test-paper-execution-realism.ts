import { getPaperTradingConfig } from "../src/config/paperTradingConfig.js";
import { simulatePaperBuyFill, simulatePaperSellFill } from "../src/services/paperTrading/paperFillSimulator.js";
import { paperPairFixture } from "./test-paper-trading-fixtures.js";

const config = getPaperTradingConfig();
const normal = simulatePaperBuyFill(paperPairFixture, 10, config, { seed: "normal" });
if (normal.priceImpactBps <= 0) throw new Error("Normal fill did not model price impact.");
if (normal.volatilitySlippageBps <= 0) throw new Error("Normal fill did not model volatility.");
if (normal.networkFeeUsd <= 0 || normal.routingFeeUsd <= 0) throw new Error("Execution costs are incomplete.");
if (normal.failureProbability <= 0 || normal.partialFillProbability <= 0) throw new Error("Fill probabilities were not calculated.");

const stale = simulatePaperBuyFill(
  { ...paperPairFixture, observedAtMs: Date.now() - (config.maxMarketDataAgeSeconds + 5) * 1_000 },
  10,
  config,
  { seed: "stale" }
);
if (stale.status !== "REJECTED_STALE" || stale.fillRatio !== 0) throw new Error("Stale quote was not rejected.");

const collapse = simulatePaperSellFill(
  { ...paperPairFixture, liquidityUsd: 5_000, priceChange5m: -25, priceChange1h: -40 },
  100_000_000,
  config,
  { seed: "collapse", referenceLiquidityUsd: 50_000, urgency: "emergency" }
);
if (collapse.liquidityDeteriorationBps < 600) throw new Error("Liquidity collapse did not increase sell difficulty.");
if (collapse.priceImpactBps < 500) throw new Error("Large illiquid sell did not produce material price impact.");
if (collapse.canExitAtDisplayedPrice) throw new Error("Illiquid collapsing position was incorrectly marked executable at the displayed price.");

console.log("✅ Paper execution models stale quotes, impact, volatility, costs, fill risk, and liquidity collapse");
