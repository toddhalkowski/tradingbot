import { env } from "../src/config/env.js";
import { topWalletSelectionService } from "../src/services/topWalletSelectionService.js";
import { classifyWalletEvidence } from "../src/services/walletEdgeExperimentService.js";

const wallets = Array.from({ length: env.maxTrackedWallets + 20 }, (_, index) => ({
  id: `wallet-${index}`,
  name: `Wallet ${index}`,
  address: `address-${index}`,
  label: null,
  isActive: true,
  trackingStatus: "CANDIDATE",
  rank: null,
  walletScore: 100 - (index % 100),
  rankingLabel: index % 5 === 0 ? "CANDIDATE" : "GOOD",
  isManuallyPinned: index < 5,
  isBlacklisted: false,
  activeSubscription: false,
  lastRankedAt: null,
  lastPromotedAt: null,
  lastDemotedAt: null,
  dataQualityScore: 80,
  memeTradeCount: 10,
  profitableTradeCount: 6,
  losingTradeCount: 4,
  estimatedRealizedPnl: null,
  estimatedUnrealizedPnl: null,
  estimatedAverageRoi: 10,
  estimatedWinRate: 60,
  rugExposureRatio: 0.1,
  staleDays: 1,
  parserConfidenceAvg: 90,
  lastSignature: null,
  lastBackfilledAt: null,
  lastSeenAt: new Date(),
  solBalance: null,
  totalTrades: 10,
  winRate: 60,
  averageRoi: 10,
  realizedPnl: null,
  unrealizedPnl: null,
  confidenceScore: 90,
  riskScore: 20,
  rejectionReason: null,
  notes: null,
  createdAt: new Date(),
  updatedAt: new Date()
}));

const selected = topWalletSelectionService.select(wallets);
console.log(`Selected wallets: ${selected.length}/${env.currentActiveWalletTarget}`);
if (selected.length > env.currentActiveWalletTarget) throw new Error("Top wallet selection exceeded current active target.");
if (selected.some((wallet) => wallet.rankingLabel === "CANDIDATE" && !wallet.isManuallyPinned)) {
  throw new Error("Candidate wallets should not be auto-selected for active tracking.");
}

const learningPool = wallets.slice(10, 18).map((wallet, index) => ({
  ...wallet,
  isManuallyPinned: false,
  trackingStatus: "NEEDS_MORE_DATA",
  rankingLabel: "NEEDS_MORE_DATA",
  providerHealthStatus: "HEALTHY",
  parserConfidenceAvg: index === 0 ? env.minParsedConfidence - 1 : env.minParsedConfidence,
  memeTradeCount: 5,
  rugExposureRatio: 0.1,
  staleDays: 1,
  profitableTradeCount: 1,
  losingTradeCount: 1
}));
const learning = topWalletSelectionService.selectLearning(learningPool, new Set(), 5);
if (learning.length !== 5) throw new Error("Wallet recovery should maintain five eligible bootstrap learners when available.");
if (learning.some((wallet) => (wallet.parserConfidenceAvg ?? 0) < env.minParsedConfidence)) {
  throw new Error("Bootstrap recovery must not lower parser-confidence qualification.");
}
console.log("✅ Wallet selection preserves a five-wallet evidence-only bootstrap floor without lowering standards");

const now = Date.now();
const focusedRecent = {
  ...learningPool[1], id: "focused-recent", address: "focused-recent",
  memeTradeShare: 0.82, verifiedMemeTrades7d: 12,
  lastMemeEventAt: new Date(now - 2 * 60 * 60_000)
};
const profitableAudit = {
  ...learningPool[2], id: "profitable-audit", address: "profitable-audit",
  memeTradeShare: 0.22, estimatedRealizedPnl: 500,
  lastMemeEventAt: new Date(now - 1 * 60 * 60_000)
};
const expired = {
  ...learningPool[3], id: "expired", address: "expired", trackingStatus: "LEARNING_POLL",
  learningSuccessfulPollCount: 3, memeTradeShare: 0.9,
  lastMemeEventAt: new Date(now - 73 * 60 * 60_000)
};
const rotated = topWalletSelectionService.selectLearning([profitableAudit, expired, focusedRecent], new Set(), 3);
if (rotated.some((wallet) => wallet.id === "expired")) {
  throw new Error("Learning wallets without meme activity for more than 72 hours must rotate out.");
}
if (rotated[0]?.id !== "focused-recent") {
  throw new Error("Recent wallets with at least 70% verified meme activity must receive discovery priority.");
}
if (!rotated.some((wallet) => wallet.id === "profitable-audit")) {
  throw new Error("Profitable non-meme-focused wallets should remain eligible for zero-influence audit learning.");
}
console.log("✅ Wallet rotation prioritizes recent 70%+ meme traders while preserving profitable audit learners");

const smallWalletSample = classifyWalletEvidence({ measuredCalls: 5, uniqueTokens: 3, medianNet1h: 12, severeLossRate: 0, adequateExitRate: 1, reliableDetectionRate: 1 });
if (smallWalletSample.eligible) throw new Error("Small wallet-edge samples must never qualify.");
const usefulWalletSample = classifyWalletEvidence({ measuredCalls: 12, uniqueTokens: 7, medianNet1h: 4, severeLossRate: 0.1, adequateExitRate: 0.9, reliableDetectionRate: 0.9 });
if (!usefulWalletSample.eligible) throw new Error("Prospectively profitable, timely and liquid wallet evidence should pass quantitative gates.");
const losingWalletSample = classifyWalletEvidence({ measuredCalls: 20, uniqueTokens: 8, medianNet1h: -2, severeLossRate: 0.1, adequateExitRate: 0.9, reliableDetectionRate: 0.9 });
if (losingWalletSample.eligible) throw new Error("Negative median wallet-edge expectancy must block qualification.");
console.log("✅ Prospective wallet-edge promotion gates require sample size, profitability, timing and exit liquidity");
