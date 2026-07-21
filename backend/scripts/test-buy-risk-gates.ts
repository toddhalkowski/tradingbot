import { getBuyStrategyConfig } from "../src/config/buyStrategyConfig.js";
import { evaluateHardGates } from "../src/services/buyStrategy/buySignalGateService.js";
import { fixturePair, fixtureSmartWallet } from "./test-buy-fixtures.js";

const config = getBuyStrategyConfig();
const risk = {
  hasOpenPosition: false,
  openPositionCount: 0,
  buysToday: 0,
  recentSellCooldownActive: false,
  failedSignalCooldownActive: false,
  dailyLossUsd: 0,
  portfolioExposureUsd: 0
};

const badLiquidity = evaluateHardGates({
  pair: fixturePair({ liquidityUsd: 5_000 }),
  config,
  smartWallet: fixtureSmartWallet(),
  risk
});

const overextended = evaluateHardGates({
  pair: fixturePair({ priceChange5m: 120 }),
  config,
  smartWallet: fixtureSmartWallet(),
  risk
});

if (badLiquidity.passed) throw new Error("Expected low-liquidity token to be rejected.");
if (overextended.passed) throw new Error("Expected overextended token to be rejected.");

console.log("✅ Buy risk gates reject unsafe fixtures");
