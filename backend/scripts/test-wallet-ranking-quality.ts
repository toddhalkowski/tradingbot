import { walletEligibilityService } from "../src/services/walletEligibilityService.js";
import { walletScoreCalculator } from "../src/services/walletScoreCalculator.js";

const baseWallet = {
  id: "sample",
  name: "Sample Wallet",
  address: "11111111111111111111111111111111",
  label: null,
  isActive: true,
  trackingStatus: "CANDIDATE",
  rank: null,
  walletScore: 0,
  rankingLabel: "CANDIDATE",
  isManuallyPinned: false,
  isBlacklisted: false,
  activeSubscription: false,
  lastRankedAt: null,
  lastPromotedAt: null,
  lastDemotedAt: null,
  dataQualityScore: 0,
  memeTradeCount: 0,
  profitableTradeCount: 0,
  losingTradeCount: 0,
  estimatedRealizedPnl: 2200,
  estimatedUnrealizedPnl: 500,
  estimatedAverageRoi: 48,
  estimatedWinRate: null,
  rugExposureRatio: 0.1,
  staleDays: 1,
  parserConfidenceAvg: 92,
  lastSignature: null,
  lastBackfilledAt: null,
  lastSeenAt: new Date(),
  solBalance: null,
  totalTrades: 16,
  winRate: 62,
  averageRoi: 48,
  realizedPnl: 2200,
  unrealizedPnl: 500,
  confidenceScore: 92,
  riskScore: 20,
  rejectionReason: null,
  notes: null,
  createdAt: new Date(),
  updatedAt: new Date()
};

const strong = walletScoreCalculator.calculate({
  wallet: baseWallet,
  memeTradeCount: 16,
  profitableTradeCount: 10,
  losingTradeCount: 6,
  averageTradeValueUsd: 220,
  averageParserConfidence: 92,
  latestEventAt: new Date(),
  rugExposureRatio: 0.1
});

const weak = walletScoreCalculator.calculate({
  wallet: { ...baseWallet, estimatedRealizedPnl: 0, estimatedUnrealizedPnl: 0, averageRoi: 0, realizedPnl: 0, unrealizedPnl: 0 },
  memeTradeCount: 2,
  profitableTradeCount: 0,
  losingTradeCount: 2,
  averageTradeValueUsd: 10,
  averageParserConfidence: 45,
  latestEventAt: new Date(Date.now() - 90 * 86_400_000),
  rugExposureRatio: 0.8
});

const strongEligibility = walletEligibilityService.canBeRanked({
  walletScore: strong.walletScore,
  memeTradeCount: strong.memeTradeCount,
  parserConfidenceAvg: strong.parserConfidenceAvg,
  staleDays: strong.staleDays,
  rugExposureRatio: strong.rugExposureRatio,
  estimatedWinRate: strong.estimatedWinRate,
  averageTradeValueUsd: strong.averageTradeValueUsd,
  estimatedRealizedPnl: 500,
  measuredTokenOutcomes: 12,
  sampleAdjustedConfidence: 80,
  verifiedMemeTrades: 24,
  verifiedMemeTrades7d: 12,
  memeTradeShare: 0.85,
  activeDays7d: 5,
  memeActivityAgeHours: 6,
  distinctOutcomeTokens: 8,
  profitFactor: 1.8,
  topTokenProfitShare: 0.30,
  topTokenTradeShare: 0.20,
  medianHoldMinutes: 90,
  closedWithin24hRate: 0.85,
  extremePumpEntryRatio: 0.05,
  lateEntryRatio: 0.10,
  lateExitRatio: 0.05,
  providerHealthy: true
});

const weakEligibility = walletEligibilityService.canBeRanked({
  walletScore: weak.walletScore,
  memeTradeCount: weak.memeTradeCount,
  parserConfidenceAvg: weak.parserConfidenceAvg,
  staleDays: weak.staleDays,
  rugExposureRatio: weak.rugExposureRatio,
  estimatedWinRate: weak.estimatedWinRate,
  averageTradeValueUsd: weak.averageTradeValueUsd,
  estimatedRealizedPnl: -50,
  measuredTokenOutcomes: 5,
  sampleAdjustedConfidence: 60,
  providerHealthy: false
});

console.log("Strong wallet:", strong.walletScore, strong.rankingLabel, strongEligibility);
console.log("Weak wallet:", weak.walletScore, weak.rankingLabel, weakEligibility);

if (!strongEligibility.eligible) throw new Error(`Strong wallet should qualify: ${strongEligibility.reason}`);
if (weakEligibility.eligible) throw new Error("Weak wallet should be rejected.");
if (strong.walletScore <= weak.walletScore) throw new Error("Strong wallet should rank above weak wallet.");
