import { getBuyStrategyConfig } from "../src/config/buyStrategyConfig.js";
import { getPaperTradingConfig } from "../src/config/paperTradingConfig.js";
import { resolveStrategyRuntimeConfig } from "../src/services/learning/strategyRuntimeConfigService.js";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const environmentBuy = getBuyStrategyConfig();
const environmentPaper = getPaperTradingConfig();
const system = resolveStrategyRuntimeConfig({
  active: {
    id: "system",
    version: 4,
    name: "System release",
    source: "system_release",
    configJson: { buyStrategy: { minLiquidityUsd: 999_999 } }
  },
  environmentBuy,
  environmentPaper
});
assert(system.buyStrategy.minLiquidityUsd === Math.max(10_000, environmentBuy.minLiquidityUsd), "System snapshots must not override current environment settings.");

const learnedInput = {
  active: {
    id: "learned",
    version: 5,
    name: "Learned strategy",
    source: "learning_shadow",
    configJson: {
      buyStrategy: { minLiquidityUsd: 14_000, maxPositionUsd: 500, realAutoBuyEnabled: true },
      paperTrading: { minBuyScore: 72, maxPositionUsd: 500, realTradingEnabled: true }
    }
  },
  environmentBuy,
  environmentPaper
};
const learned = resolveStrategyRuntimeConfig(learnedInput);
const learnedAgain = resolveStrategyRuntimeConfig(learnedInput);
assert(learned.learnedOverridesApplied, "Learned configuration should be applied.");
assert(learned.buyStrategy.minLiquidityUsd === 14_000, "Approved learned liquidity should reach runtime.");
assert(learned.paperTrading.minBuyScore === 72, "Approved learned paper score should reach runtime.");
assert(learned.buyStrategy.maxPositionUsd === 20 && learned.paperTrading.maxPositionUsd === 20, "Position size must remain capped at $20.");
assert(!learned.buyStrategy.realAutoBuyEnabled && !learned.paperTrading.realTradingEnabled, "Learned configuration must not enable real trading.");
assert(learned.strategyHash === learnedAgain.strategyHash, "Resolved strategy hash must be deterministic.");

console.log("Strategy runtime configuration checks passed.");
