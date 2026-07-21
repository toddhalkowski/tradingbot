import { env } from "../config/env.js";
import { trackedWalletRepository, mapTrackedWallet, type TrackedWalletRecord } from "../db/repositories/trackedWalletRepository.js";
import { walletCandidateRepository } from "../db/repositories/walletCandidateRepository.js";
import { walletRankingRepository } from "../db/repositories/walletRankingRepository.js";
import { quickNodeWebSocketManager } from "../integrations/quicknode/quickNodeWebSocket.js";
import { logger } from "../utils/logger.js";
import { topWalletSelectionService } from "./topWalletSelectionService.js";
import { walletRankingService } from "./walletRankingService.js";

function walletWasActive(wallet: TrackedWalletRecord) {
  return wallet.trackingStatus === "ACTIVE_TOP" || wallet.trackingStatus === "ACTIVE_TOP_150" || wallet.trackingStatus === "MANUAL_PINNED" || wallet.trackingStatus === "LEARNING_ACTIVE";
}

function isQualifiedWallet(wallet: TrackedWalletRecord) {
  return wallet.isManuallyPinned || (wallet.rejectionReason === null && ["ELITE", "STRONG", "GOOD"].includes(wallet.rankingLabel));
}

function isNeedsMoreDataWallet(wallet: TrackedWalletRecord) {
  return wallet.rankingLabel === "NEEDS_MORE_DATA" || wallet.trackingStatus === "NEEDS_MORE_DATA" || wallet.trackingStatus === "LEARNING_ACTIVE";
}

export const walletRebalanceService = {
  async rebalance() {
    logger.info("[WALLET_RANKING_STARTED]", { currentActiveWalletTarget: env.currentActiveWalletTarget, maxTrackedWallets: env.maxTrackedWallets });
    const run = await walletRankingRepository.startRun();
    let promotedWallets = 0;
    let demotedWallets = 0;
    let errorCount = 0;

    try {
      await walletRankingService.rankAllWallets();
      const wallets = await trackedWalletRepository.eligibleForRanking();
      const selected = topWalletSelectionService.select(wallets);
      const selectedIds = new Set(selected.map((wallet) => wallet.id));
      const remainingSlots = Math.max(0, env.currentActiveWalletTarget - selected.length);
      const learningLimit = selected.length === 0 ? Math.min(5, remainingSlots) : Math.min(3, remainingSlots);
      const learningSelected = topWalletSelectionService.selectLearning(wallets, selectedIds, learningLimit);
      const learningIds = new Set(learningSelected.map((wallet) => wallet.id));
      const qualifiedWallets = wallets.filter(isQualifiedWallet).length;
      const needsMoreDataWallets = wallets.filter(isNeedsMoreDataWallet).length;
      const rejectedWallets = wallets.filter((wallet) => wallet.rejectionReason !== null && !isNeedsMoreDataWallet(wallet)).length;

      let rank = 1;
      for (const wallet of wallets) {
        const selectedWallet = selectedIds.has(wallet.id);
        const learningWallet = learningIds.has(wallet.id);
        const nextStatus = wallet.isManuallyPinned
          ? "MANUAL_PINNED"
          : selectedWallet
            ? "ACTIVE_TOP"
            : learningWallet
              ? "LEARNING_ACTIVE"
              : wallet.isBlacklisted
                ? "BLACKLISTED"
                : isNeedsMoreDataWallet(wallet)
                  ? "NEEDS_MORE_DATA"
                  : "PAUSED";
        const promoted = (selectedWallet || learningWallet) && !walletWasActive(wallet);
        const demoted = !selectedWallet && !learningWallet && walletWasActive(wallet) && !wallet.isManuallyPinned;
        if (promoted) promotedWallets += 1;
        if (demoted) {
          demotedWallets += 1;
          quickNodeWebSocketManager.unsubscribeFromWallet(wallet.address);
        }

        const walletRank = selectedWallet ? rank++ : null;
        await trackedWalletRepository.updateRanking(wallet.id, {
          rank: walletRank,
          walletScore: wallet.walletScore,
          rankingLabel: wallet.rankingLabel,
          trackingStatus: nextStatus,
          dataQualityScore: wallet.dataQualityScore,
          memeTradeCount: wallet.memeTradeCount,
          profitableTradeCount: wallet.profitableTradeCount,
          losingTradeCount: wallet.losingTradeCount,
          estimatedAverageRoi: wallet.estimatedAverageRoi ? Number(wallet.estimatedAverageRoi.toString()) : null,
          estimatedWinRate: wallet.estimatedWinRate ? Number(wallet.estimatedWinRate.toString()) : null,
          rugExposureRatio: wallet.rugExposureRatio ? Number(wallet.rugExposureRatio.toString()) : null,
          staleDays: wallet.staleDays,
          parserConfidenceAvg: wallet.parserConfidenceAvg,
          rejectionReason: selectedWallet || learningWallet || isNeedsMoreDataWallet(wallet) ? null : wallet.rejectionReason,
          activeSubscription: (selectedWallet || learningWallet) && wallet.activeSubscription,
          promoted,
          demoted
        });
        await walletRankingRepository.createSnapshot({
          walletId: wallet.id,
          address: wallet.address,
          rank: walletRank,
          walletScore: wallet.walletScore,
          rankingLabel: wallet.rankingLabel,
          trackingStatus: nextStatus,
          reason: promoted
            ? learningWallet ? "Promoted to learning-active tracking to gather more wallet data." : `Promoted into active top ${env.currentActiveWalletTarget}.`
            : demoted ? `Demoted outside active top ${env.currentActiveWalletTarget}.`
              : isNeedsMoreDataWallet(wallet) ? "Needs more parsed meme coin activity before qualification."
                : wallet.rejectionReason ?? "Ranking refreshed."
        });
        if (promoted && selectedWallet) logger.info("[WALLET_PROMOTED_TO_ACTIVE_TOP]", { wallet: wallet.address, rank: walletRank });
        if (demoted) logger.info("[WALLET_DEMOTED_FROM_ACTIVE_TOP]", { wallet: wallet.address, reason: wallet.rejectionReason ?? "outside active target" });
        if (learningWallet) logger.info("[WALLET_LEARNING_ACTIVE]", { wallet: wallet.address, reason: "needs more parsed wallet activity" });
        if (!selectedWallet && !learningWallet && !wallet.isBlacklisted && !wallet.isManuallyPinned && !isNeedsMoreDataWallet(wallet)) logger.info("[WALLET_CANDIDATE_REJECTED]", { wallet: wallet.address, reason: wallet.rejectionReason ?? "outside active target" });
        await walletCandidateRepository.updateEvaluation(wallet.address, {
          preliminaryScore: wallet.walletScore,
          evaluationStatus: selectedWallet ? "QUALIFIED" : isNeedsMoreDataWallet(wallet) || learningWallet ? "NEEDS_MORE_DATA" : wallet.rejectionReason ? "REJECTED" : "EVALUATED",
          rejectionReason: selectedWallet ? null : isNeedsMoreDataWallet(wallet) || learningWallet ? "needs more parsed meme coin activity before qualification" : wallet.rejectionReason ?? "outside active target",
          evaluatedSignatureCount: wallet.memeTradeCount,
          memeTradeCount: wallet.memeTradeCount,
          parserConfidenceAvg: wallet.parserConfidenceAvg
        }).catch(() => undefined);
      }

      const activeCount = selected.length + learningSelected.length;
      if (activeCount >= env.currentActiveWalletTarget) logger.info("[WALLET_ACTIVE_TARGET_REACHED]", { activeCount, currentActiveWalletTarget: env.currentActiveWalletTarget });
      await walletRankingRepository.finishRun(run.id, {
        evaluatedWallets: wallets.length,
        qualifiedWallets,
        rejectedWallets,
        promotedWallets,
        demotedWallets,
        activeWalletCount: activeCount,
        targetWalletCount: env.currentActiveWalletTarget,
        maxWalletCount: env.maxTrackedWallets,
        errorCount
      });
      logger.info("[WALLET_RANKING_FINISHED]", { evaluatedWallets: wallets.length, qualifiedWallets, rejectedWallets, promotedWallets, demotedWallets, activeWalletCount: activeCount });
      return {
        evaluatedWallets: wallets.length,
        qualifiedWallets,
        needsMoreDataWallets,
        rejectedWallets,
        promotedWallets,
        demotedWallets,
        activeWalletCount: activeCount,
        learningActiveWalletCount: learningSelected.length,
        currentActiveWalletTarget: env.currentActiveWalletTarget,
        maxTrackedWallets: env.maxTrackedWallets,
        wallets: (await trackedWalletRepository.top()).map(mapTrackedWallet)
      };
    } catch (error) {
      errorCount += 1;
      await walletRankingRepository.finishRun(run.id, {
        evaluatedWallets: 0,
        qualifiedWallets: 0,
        rejectedWallets: 0,
        promotedWallets,
        demotedWallets,
        activeWalletCount: 0,
        targetWalletCount: env.currentActiveWalletTarget,
        maxWalletCount: env.maxTrackedWallets,
        errorCount,
        status: "failed"
      }).catch(() => undefined);
      throw error;
    }
  }
};
