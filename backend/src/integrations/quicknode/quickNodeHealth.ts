import { env } from "../../config/env.js";
import { trackedWalletRepository } from "../../db/repositories/trackedWalletRepository.js";
import { walletCandidateRepository } from "../../db/repositories/walletCandidateRepository.js";
import { walletRankingRepository } from "../../db/repositories/walletRankingRepository.js";
import { quickNodeClient } from "./quickNodeClient.js";
import { quickNodeWebSocketManager } from "./quickNodeWebSocket.js";
import { solanaTrackerClient } from "../solanaTracker/solanaTrackerClient.js";

export async function getQuickNodeHealth() {
  const [rpc, solanaTracker, counts, candidateCounts, lastRun, rejectedReasons, topRejectedReasons] = await Promise.all([
    quickNodeClient.getHealthStatus(),
    solanaTrackerClient.getHealthStatus().catch(() => ({
      configured: solanaTrackerClient.isConfigured(),
      enabled: solanaTrackerClient.isEnabled(),
      online: false,
      message: "SolanaTracker health check failed."
    })),
    trackedWalletRepository.counts().catch(() => ({
      activeTrackedWalletCount: 0,
      qualifiedActiveWalletCount: 0,
      learningActiveWalletCount: 0,
      candidateCount: 0,
      needsMoreDataWalletCount: 0,
      pausedWalletCount: 0,
      rejectedTrackedWalletCount: 0,
      blacklistedWalletCount: 0,
      activeSubscriptionCount: 0
    })),
    walletCandidateRepository.counts().catch(() => ({
      candidateWalletCount: 0,
      qualifiedCandidateCount: 0,
      needsMoreDataCandidateCount: 0,
      rejectedCandidateCount: 0
    })),
    walletRankingRepository.latestRun().catch(() => undefined),
    walletRankingRepository.recentRejectedReasons().catch(() => []),
    walletRankingRepository.topRejectedReasons().catch(() => [])
  ]);
  const recommendedNextAction = (() => {
    if (!rpc.configured) return "Add QUICKNODE_SOLANA_RPC_URL, then run npm run test:quicknode.";
    if (!rpc.rpcOnline) return "QuickNode RPC is configured but not responding. Check the RPC URL and QuickNode dashboard.";
    if (counts.activeTrackedWalletCount === 0 && candidateCounts.candidateWalletCount === 0) return "Run npm run wallets:discover-smart to collect candidate wallets.";
    if (counts.activeTrackedWalletCount === 0 && (counts.needsMoreDataWalletCount > 0 || candidateCounts.needsMoreDataCandidateCount > 0)) return "Run wallet rebalance or keep the worker running so 3-5 learning wallets can gather more parsed activity.";
    if (counts.qualifiedActiveWalletCount === 0 && counts.learningActiveWalletCount > 0) return "Learning wallets are active. Let them collect data; buy confirmation remains strict until wallets qualify.";
    if (counts.qualifiedActiveWalletCount < env.currentActiveWalletTarget) return "Keep discovery/ranking running. The bot is tracking viable wallets but has not filled the strict top-20 yet.";
    return "Wallet tracking is healthy. Qualified top wallets are available for smart-wallet confirmation.";
  })();
  return {
    rpc: {
      ...rpc,
      online: rpc.rpcOnline,
      message: rpc.message
    },
    solanaTracker,
    websocket: quickNodeWebSocketManager.getStatus(),
    currentActiveWalletTarget: env.currentActiveWalletTarget,
    maxTrackedWallets: env.maxTrackedWallets,
    maxActiveWalletSubscriptions: env.maxActiveWalletSubscriptions,
    discovery: {
      version: env.enableSmartWalletDiscoveryV2 ? "trade_first_v2" : "legacy",
      enabled: env.enableCandidateDiscovery,
      maxPairs: env.walletDiscoveryV2MaxPairs,
      signaturesPerPair: env.walletDiscoveryV2SignaturesPerPair,
      maxTransactionsPerRun: env.walletDiscoveryV2MaxTransactionsPerRun,
      minCandidateScore: env.walletDiscoveryV2MinCandidateScore
    },
    activeTrackedWalletCount: counts.activeTrackedWalletCount,
    qualifiedActiveWalletCount: counts.qualifiedActiveWalletCount,
    learningActiveWalletCount: counts.learningActiveWalletCount,
    candidateCount: counts.candidateCount,
    needsMoreDataWalletCount: counts.needsMoreDataWalletCount,
    candidateWalletCount: candidateCounts.candidateWalletCount,
    qualifiedCandidateCount: candidateCounts.qualifiedCandidateCount,
    needsMoreDataCandidateCount: candidateCounts.needsMoreDataCandidateCount,
    rejectedCandidateCount: candidateCounts.rejectedCandidateCount,
    pausedWalletCount: counts.pausedWalletCount,
    rejectedTrackedWalletCount: counts.rejectedTrackedWalletCount,
    blacklistedWalletCount: counts.blacklistedWalletCount,
    activeSubscriptionCount: Math.min(counts.activeSubscriptionCount, env.maxActiveWalletSubscriptions),
    lastRankingRun: lastRun ? {
      id: lastRun.id,
      startedAt: lastRun.startedAt.toISOString(),
      finishedAt: lastRun.finishedAt?.toISOString() ?? null,
      evaluatedWallets: lastRun.evaluatedWallets,
      qualifiedWallets: lastRun.qualifiedWallets,
      rejectedWallets: lastRun.rejectedWallets,
      promotedWallets: lastRun.promotedWallets,
      demotedWallets: lastRun.demotedWallets,
      activeWalletCount: lastRun.activeWalletCount,
      targetWalletCount: lastRun.targetWalletCount,
      maxWalletCount: lastRun.maxWalletCount,
      status: lastRun.status
    } : null,
    lastRankingRunStatus: lastRun?.status ?? null,
    lastRankingRunRejectedReasons: rejectedReasons.map((row) => ({
      address: row.address,
      reason: row.reason,
      createdAt: row.createdAt.toISOString()
    })),
    topRejectionReasons: topRejectedReasons,
    recommendedNextAction,
    nextRankingRunMinutes: env.walletRankingIntervalMinutes
  };
}
