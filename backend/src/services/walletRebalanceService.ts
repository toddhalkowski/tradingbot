import { env } from "../config/env.js";
import { trackedWalletRepository, mapTrackedWallet, type TrackedWalletRecord } from "../db/repositories/trackedWalletRepository.js";
import { walletCandidateRepository } from "../db/repositories/walletCandidateRepository.js";
import { walletRankingRepository } from "../db/repositories/walletRankingRepository.js";
import { solanaReadWebSocketManager } from "../integrations/solanaRead/solanaReadWebSocket.js";
import { logger } from "../utils/logger.js";
import { topWalletSelectionService } from "./topWalletSelectionService.js";
import { walletRankingService } from "./walletRankingService.js";
import { walletEdgePromotionService } from "./walletEdgePromotionService.js";

function walletWasActive(wallet: TrackedWalletRecord) {
  return ["QUALIFIED_ACTIVE", "QUALIFIED_SHADOW", "LEARNING_POLL", "MANUAL_PINNED"].includes(wallet.trackingStatus);
}

function isQualifiedWallet(wallet: TrackedWalletRecord) {
  return wallet.isManuallyPinned || (wallet.rejectionReason === null && ["ELITE", "STRONG", "GOOD"].includes(wallet.rankingLabel));
}

function isNeedsMoreDataWallet(wallet: TrackedWalletRecord) {
  return wallet.rankingLabel === "NEEDS_MORE_DATA" || wallet.trackingStatus === "NEEDS_MORE_DATA" || wallet.trackingStatus === "LEARNING_POLL";
}

function isProfitableNonMemeAudit(wallet: TrackedWalletRecord) {
  const netPnl = Number(wallet.estimatedRealizedPnl?.toString() ?? 0);
  const memeShare = Number(wallet.memeTradeShare?.toString() ?? 0);
  return netPnl > 0 &&
    (wallet.completedWalletOutcomes ?? 0) >= env.minCompletedWalletOutcomes &&
    memeShare > 0 && memeShare < env.minVerifiedMemeTradeShare;
}

function qualifiedLifecycleState(wallet: TrackedWalletRecord, approvedWalletIds: Set<string>) {
  if (wallet.trackingStatus === "QUALIFIED_ACTIVE") return "QUALIFIED_ACTIVE";
  if (wallet.trackingStatus === "QUALIFIED_SHADOW" && approvedWalletIds.has(wallet.id)) return "QUALIFIED_ACTIVE";
  return "QUALIFIED_SHADOW";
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
      const approvedWalletIds = await walletEdgePromotionService.approvedWalletIds();
      const selected = topWalletSelectionService.select(wallets);
      const selectedIds = new Set(selected.map((wallet) => wallet.id));
      const combinedActiveCap = Math.min(20, env.currentActiveWalletTarget);
      const remainingSlots = Math.max(0, combinedActiveCap - selected.length);
      const learningFloor = Math.min(5, remainingSlots);
      const preferredLearningTarget = Math.min(
        8,
        env.preferredLearningWallets,
        env.maxLearningWallets,
        remainingSlots
      );
      const learningLimit = remainingSlots >= learningFloor
        ? Math.max(learningFloor, preferredLearningTarget)
        : remainingSlots;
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
            ? qualifiedLifecycleState(wallet, approvedWalletIds)
            : learningWallet
              ? "LEARNING_POLL"
              : isProfitableNonMemeAudit(wallet)
                ? "LEARNING_AUDIT"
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
          solanaReadWebSocketManager.unsubscribeFromWallet(wallet.address);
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
          estimatedRealizedPnl: wallet.estimatedRealizedPnl ? Number(wallet.estimatedRealizedPnl.toString()) : null,
          estimatedWinRate: wallet.estimatedWinRate ? Number(wallet.estimatedWinRate.toString()) : null,
          rugExposureRatio: wallet.rugExposureRatio ? Number(wallet.rugExposureRatio.toString()) : null,
          staleDays: wallet.staleDays,
          parserConfidenceAvg: wallet.parserConfidenceAvg,
          rejectionReason: selectedWallet || learningWallet || isNeedsMoreDataWallet(wallet) || isProfitableNonMemeAudit(wallet)
            ? null : wallet.rejectionReason,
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
        if (promoted && selectedWallet) logger.info("[WALLET_PROMOTED_TO_QUALIFIED_SHADOW]", { wallet: wallet.address, rank: walletRank });
        if (demoted) logger.info("[WALLET_DEMOTED_FROM_ACTIVE_TOP]", { wallet: wallet.address, reason: wallet.rejectionReason ?? "outside active target" });
        if (learningWallet) logger.info("[WALLET_LEARNING_POLL]", { wallet: wallet.address, reason: "bootstrap evidence collection only; zero trading influence" });
        if (!selectedWallet && !learningWallet && !wallet.isBlacklisted && !wallet.isManuallyPinned && !isNeedsMoreDataWallet(wallet)) logger.info("[WALLET_CANDIDATE_REJECTED]", { wallet: wallet.address, reason: wallet.rejectionReason ?? "outside active target" });
        await walletCandidateRepository.updateEvaluation(wallet.address, {
          preliminaryScore: wallet.walletScore,
          evaluationStatus: selectedWallet ? "QUALIFIED" : isNeedsMoreDataWallet(wallet) || learningWallet
            ? "NEEDS_MORE_DATA" : isProfitableNonMemeAudit(wallet) ? "EVALUATED" : wallet.rejectionReason ? "REJECTED" : "EVALUATED",
          rejectionReason: selectedWallet ? null : isNeedsMoreDataWallet(wallet) || learningWallet
            ? "needs more parsed meme coin activity before qualification"
            : isProfitableNonMemeAudit(wallet)
              ? "profitable non-meme-focused wallet retained for zero-influence audit only"
              : wallet.rejectionReason ?? "outside active target",
          evaluatedSignatureCount: wallet.memeTradeCount,
          memeTradeCount: wallet.memeTradeCount,
          parserConfidenceAvg: wallet.parserConfidenceAvg
        }).catch(() => undefined);
      }

      const activeCount = selected.length + learningSelected.length;
      if (learningSelected.length < learningFloor) {
        logger.warn("[WALLET_BOOTSTRAP_FLOOR_UNFILLED]", {
          selected: learningSelected.length,
          minimum: learningFloor,
          preferred: preferredLearningTarget,
          maximum: Math.min(10, env.maxLearningWallets),
          credibleCandidatesAvailable: learningSelected.length,
          remainingCombinedSlots: remainingSlots
        });
      }
      if (activeCount > combinedActiveCap) {
        throw new Error(`Wallet rebalance exceeded combined active cap (${activeCount}/${combinedActiveCap}).`);
      }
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
        learningWalletMinimum: learningFloor,
        learningWalletPreferred: preferredLearningTarget,
        learningWalletMaximum: Math.min(10, env.maxLearningWallets),
        combinedActiveCap,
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
