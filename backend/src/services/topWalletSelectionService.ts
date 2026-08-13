import { env } from "../config/env.js";
import type { TrackedWalletRecord } from "../db/repositories/trackedWalletRepository.js";

export const topWalletSelectionService = {
  select(wallets: TrackedWalletRecord[]) {
    const selectableLabels = ["ELITE", "STRONG", "GOOD"];
    const pinned = wallets
      .filter((wallet) => wallet.isManuallyPinned && !wallet.isBlacklisted && wallet.isActive)
      .slice(0, env.qualifiedWalletTarget);

    const remainingSlots = Math.max(0, env.qualifiedWalletTarget - pinned.length);
    const pinnedIds = new Set(pinned.map((wallet) => wallet.id));
    const ranked = wallets
      .filter((wallet) => !pinnedIds.has(wallet.id) && !wallet.isBlacklisted && wallet.isActive)
      .filter((wallet) => selectableLabels.includes(wallet.rankingLabel))
      .filter((wallet) => wallet.rejectionReason === null)
      .filter((wallet) => wallet.providerHealthStatus === "HEALTHY")
      .sort((a, b) => (b.walletScore ?? 0) - (a.walletScore ?? 0))
      .slice(0, remainingSlots);

    return [...pinned, ...ranked];
  },

  selectLearning(wallets: TrackedWalletRecord[], excludedIds = new Set<string>(), limit = 5) {
    const protectedTenure = (wallet: TrackedWalletRecord) => wallet.trackingStatus === "LEARNING_POLL" &&
      wallet.learningSuccessfulPollCount < 2 &&
      wallet.learningPollStartedAt !== null &&
      Date.now() - wallet.learningPollStartedAt.getTime() < 72 * 60 * 60_000;
    const obviousAbuse = (wallet: TrackedWalletRecord) => /abuse|sybil|wash trad|bot farm|coordinated manipulation/i.test(
      `${wallet.rejectionReason ?? ""} ${wallet.notes ?? ""}`
    );
    const memeActivityAgeHours = (wallet: TrackedWalletRecord) => wallet.lastMemeEventAt
      ? Math.max(0, (Date.now() - wallet.lastMemeEventAt.getTime()) / 3_600_000)
      : Number.POSITIVE_INFINITY;
    const expiredLearningWallet = (wallet: TrackedWalletRecord) =>
      wallet.trackingStatus === "LEARNING_POLL" &&
      wallet.learningSuccessfulPollCount >= 2 &&
      memeActivityAgeHours(wallet) > env.maxLearningMemeActivityAgeHours;
    const memeFocus = (wallet: TrackedWalletRecord) => Number(wallet.memeTradeShare?.toString() ?? 0);
    return wallets
      .filter((wallet) => !excludedIds.has(wallet.id) && !wallet.isManuallyPinned && !wallet.isBlacklisted && wallet.isActive)
      .filter((wallet) => !obviousAbuse(wallet))
      .filter((wallet) => !expiredLearningWallet(wallet))
      .filter((wallet) => ["NEEDS_MORE_DATA", "LEARNING_POLL", "CANDIDATE"].includes(wallet.trackingStatus))
      .filter((wallet) => protectedTenure(wallet) || ["HEALTHY", "UNTESTED"].includes(wallet.providerHealthStatus))
      .filter((wallet) => protectedTenure(wallet) || wallet.memeTradeCount > 0)
      .filter((wallet) => protectedTenure(wallet) || wallet.parserConfidenceAvg === null || wallet.parserConfidenceAvg >= env.minParsedConfidence)
      .filter((wallet) => Number(wallet.rugExposureRatio?.toString() ?? 0) <= env.maxRugExposureRatio)
      .filter((wallet) => protectedTenure(wallet) || wallet.staleDays !== null && wallet.staleDays <= 3)
      .filter((wallet) => {
        const measured = wallet.profitableTradeCount + wallet.losingTradeCount;
        const netPnl = Number(wallet.estimatedRealizedPnl?.toString() ?? 0);
        return measured < 5 || netPnl > 0;
      })
      .sort((a, b) => {
        const tenureDifference = Number(protectedTenure(b)) - Number(protectedTenure(a));
        if (tenureDifference !== 0) return tenureDifference;
        const memeFocusedDifference = Number(memeFocus(b) >= env.minVerifiedMemeTradeShare) -
          Number(memeFocus(a) >= env.minVerifiedMemeTradeShare);
        if (memeFocusedDifference !== 0) return memeFocusedDifference;
        const recencyDifference = memeActivityAgeHours(a) - memeActivityAgeHours(b);
        if (Number.isFinite(recencyDifference) && recencyDifference !== 0) return recencyDifference;
        const bQuality = (memeFocus(b) * 1_000) + (b.memeTradeCount * 12) +
          (b.parserConfidenceAvg ?? 0) + (b.dataQualityScore ?? 0) + (b.walletScore ?? 0);
        const aQuality = (memeFocus(a) * 1_000) + (a.memeTradeCount * 12) +
          (a.parserConfidenceAvg ?? 0) + (a.dataQualityScore ?? 0) + (a.walletScore ?? 0);
        return bQuality - aQuality;
      })
      .slice(0, limit);
  }
};
