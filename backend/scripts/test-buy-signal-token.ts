import { buyStrategyService } from "../src/services/buyStrategy/buyStrategyService.js";

const tokenAddress = process.argv[2];

if (!tokenAddress) {
  console.error("Usage: npm run test:buy-signal-token -- <solana-token-address>");
  process.exit(1);
}

const result = await buyStrategyService.evaluateToken({
  chainId: "solana",
  tokenAddress,
  persist: true
});

console.log(JSON.stringify({
  recommendation: result.recommendation,
  buyScore: result.buyScore,
  setupType: result.setupType,
  suggestedPositionUsd: result.suggestedPositionUsd,
  rejectionReason: result.rejectionReason,
  reasons: result.reasons
}, null, 2));

console.log("✅ Live buy-signal token evaluation completed");
