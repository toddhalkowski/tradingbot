import { getBuyStrategyConfig } from "../src/config/buyStrategyConfig.js";
import { calculateSuggestedPositionUsd } from "../src/services/buyStrategy/positionSizingService.js";
import { fixtureSmartWallet } from "./test-buy-fixtures.js";

const config = getBuyStrategyConfig();
const size = calculateSuggestedPositionUsd({
  recommendation: "BUY_NOW",
  buyScore: 99,
  riskLevel: "medium",
  liquidityUsd: 100_000,
  smartWallet: fixtureSmartWallet({ confirmationLevel: "strong", highestWalletScore: 95 }),
  config
});

if (size === null) throw new Error("Expected BUY_NOW sizing.");
if (size > 20) throw new Error(`Position size exceeded $20: ${size}`);
if (size < 5) throw new Error(`Position size dropped below $5: ${size}`);

console.log(`✅ Buy position sizing capped safely at $${size}`);
