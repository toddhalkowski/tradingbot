import { env } from "../src/config/env.js";
import { topWalletSelectionService } from "../src/services/topWalletSelectionService.js";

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
