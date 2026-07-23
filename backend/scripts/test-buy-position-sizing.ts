import { getBuyStrategyConfig } from "../src/config/buyStrategyConfig.js";
import { calculatePaperPositionUsd, calculateSuggestedPositionUsd } from "../src/services/buyStrategy/positionSizingService.js";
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

const weakerPaperSize = calculatePaperPositionUsd({
  buyScore: 55,
  riskLevel: "medium",
  liquidityUsd: 100_000,
  smartWalletConfirmationLevel: "none",
  minPositionUsd: 5,
  basePositionUsd: 5,
  maxPositionUsd: 20
});
const strongerPaperSize = calculatePaperPositionUsd({
  buyScore: 92,
  riskLevel: "medium",
  liquidityUsd: 100_000,
  smartWalletConfirmationLevel: "strong",
  minPositionUsd: 5,
  basePositionUsd: 5,
  maxPositionUsd: 20
});
if (weakerPaperSize !== 5) throw new Error(`Expected weaker paper trade to remain $5, got $${weakerPaperSize}.`);
if (strongerPaperSize !== 20) throw new Error(`Expected strongest paper trade to cap at $20, got $${strongerPaperSize}.`);

console.log(`✅ Buy position sizing capped safely at $${size}`);
console.log(`✅ Paper position sizing scales from $${weakerPaperSize} to $${strongerPaperSize}`);
