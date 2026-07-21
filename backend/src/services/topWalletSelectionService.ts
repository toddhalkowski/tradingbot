import { env } from "../config/env.js";
import type { TrackedWalletRecord } from "../db/repositories/trackedWalletRepository.js";

export const topWalletSelectionService = {
  select(wallets: TrackedWalletRecord[]) {
    const selectableLabels = ["ELITE", "STRONG", "GOOD"];
    const pinned = wallets
      .filter((wallet) => wallet.isManuallyPinned && !wallet.isBlacklisted && wallet.isActive)
      .slice(0, env.currentActiveWalletTarget);

    const remainingSlots = Math.max(0, env.currentActiveWalletTarget - pinned.length);
    const pinnedIds = new Set(pinned.map((wallet) => wallet.id));
    const ranked = wallets
      .filter((wallet) => !pinnedIds.has(wallet.id) && !wallet.isBlacklisted && wallet.isActive)
      .filter((wallet) => selectableLabels.includes(wallet.rankingLabel))
      .filter((wallet) => wallet.rejectionReason === null)
      .sort((a, b) => (b.walletScore ?? 0) - (a.walletScore ?? 0))
      .slice(0, remainingSlots);

    return [...pinned, ...ranked];
  },

  selectLearning(wallets: TrackedWalletRecord[], excludedIds = new Set<string>(), limit = 5) {
    return wallets
      .filter((wallet) => !excludedIds.has(wallet.id) && !wallet.isManuallyPinned && !wallet.isBlacklisted && wallet.isActive)
      .filter((wallet) => wallet.rejectionReason === null)
      .filter((wallet) => ["NEEDS_MORE_DATA", "LEARNING_ACTIVE", "CANDIDATE", "PAUSED"].includes(wallet.trackingStatus))
      .filter((wallet) => wallet.rankingLabel === "NEEDS_MORE_DATA" || wallet.rankingLabel === "WATCHLIST")
      .sort((a, b) => {
        const bQuality = (b.memeTradeCount * 12) + (b.parserConfidenceAvg ?? 0) + (b.dataQualityScore ?? 0) + (b.walletScore ?? 0);
        const aQuality = (a.memeTradeCount * 12) + (a.parserConfidenceAvg ?? 0) + (a.dataQualityScore ?? 0) + (a.walletScore ?? 0);
        return bQuality - aQuality;
      })
      .slice(0, limit);
  }
};
