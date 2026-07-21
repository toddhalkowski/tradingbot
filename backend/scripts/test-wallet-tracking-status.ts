import { getQuickNodeHealth } from "../src/integrations/quicknode/quickNodeHealth.js";

const status = await getQuickNodeHealth();

console.log("Wallet tracking status:", {
  activeTrackedWalletCount: status.activeTrackedWalletCount,
  qualifiedActiveWalletCount: status.qualifiedActiveWalletCount,
  learningActiveWalletCount: status.learningActiveWalletCount,
  currentActiveWalletTarget: status.currentActiveWalletTarget,
  maxTrackedWallets: status.maxTrackedWallets,
  quickNodeOnline: status.rpc.online,
  solanaTrackerConfigured: status.solanaTracker.configured,
  solanaTrackerEnabled: status.solanaTracker.enabled,
  solanaTrackerOnline: status.solanaTracker.online,
  candidateWalletCount: status.candidateWalletCount,
  qualifiedCandidateCount: status.qualifiedCandidateCount,
  needsMoreDataWalletCount: status.needsMoreDataWalletCount,
  needsMoreDataCandidateCount: status.needsMoreDataCandidateCount,
  rejectedCandidateCount: status.rejectedCandidateCount,
  rejectedTrackedWalletCount: status.rejectedTrackedWalletCount,
  activeSubscriptionCount: status.activeSubscriptionCount,
  lastRankingRunStatus: status.lastRankingRunStatus,
  recommendedNextAction: status.recommendedNextAction
});

if (status.currentActiveWalletTarget !== 20) throw new Error("Status target should be 20.");
if (status.maxTrackedWallets > 50) throw new Error("Status future max should be 50 or less.");
if (status.activeTrackedWalletCount > status.currentActiveWalletTarget) throw new Error("Active tracked wallet count exceeds target.");
if (status.activeSubscriptionCount > status.maxActiveWalletSubscriptions) throw new Error("Active subscription count exceeds cap.");

console.log("Wallet tracking status check passed.");
