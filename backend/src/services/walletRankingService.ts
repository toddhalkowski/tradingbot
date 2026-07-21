import { prisma } from "../db/client.js";
import { trackedWalletRepository, mapTrackedWallet, type TrackedWalletRecord } from "../db/repositories/trackedWalletRepository.js";
import { walletScoreCalculator } from "./walletScoreCalculator.js";
import { walletEligibilityService } from "./walletEligibilityService.js";

type WalletEventStats = {
  memeTradeCount: number;
  profitableTradeCount: number;
  losingTradeCount: number;
  averageTradeValueUsd: { toString(): string } | number | null;
  averageParserConfidence: number | null;
  latestEventAt: Date | null;
};

function toNumber(value: { toString(): string } | number | null | undefined) {
  if (value === null || value === undefined) return null;
  return Number(value.toString());
}

async function loadWalletStats(walletId: string) {
  const rows = await prisma.$queryRaw<WalletEventStats[]>`
    SELECT
      COUNT(*) FILTER (WHERE event_type IN ('BUY', 'SELL', 'SWAP'))::int AS "memeTradeCount",
      COUNT(*) FILTER (WHERE event_type = 'SELL' AND COALESCE(value_usd, 0) > 0)::int AS "profitableTradeCount",
      COUNT(*) FILTER (WHERE event_type = 'SELL' AND COALESCE(value_usd, 0) <= 0)::int AS "losingTradeCount",
      AVG(value_usd) FILTER (WHERE value_usd IS NOT NULL) AS "averageTradeValueUsd",
      AVG(parser_confidence)::int AS "averageParserConfidence",
      MAX(event_time) AS "latestEventAt"
    FROM wallet_events
    WHERE wallet_id = ${walletId}::uuid
  `;
  return rows[0] ?? {
    memeTradeCount: 0,
    profitableTradeCount: 0,
    losingTradeCount: 0,
    averageTradeValueUsd: null,
    averageParserConfidence: 0,
    latestEventAt: null
  };
}

export const walletRankingService = {
  async rankWallet(wallet: TrackedWalletRecord) {
    const stats = await loadWalletStats(wallet.id);
    const score = walletScoreCalculator.calculate({
      wallet,
      memeTradeCount: stats.memeTradeCount,
      profitableTradeCount: stats.profitableTradeCount,
      losingTradeCount: stats.losingTradeCount,
      averageTradeValueUsd: toNumber(stats.averageTradeValueUsd),
      averageParserConfidence: stats.averageParserConfidence,
      latestEventAt: stats.latestEventAt,
      rugExposureRatio: toNumber(wallet.rugExposureRatio) ?? 0
    });
    const eligibility = walletEligibilityService.canBeRanked({
      walletScore: score.walletScore,
      memeTradeCount: score.memeTradeCount,
      parserConfidenceAvg: score.parserConfidenceAvg,
      staleDays: score.staleDays,
      rugExposureRatio: score.rugExposureRatio,
      estimatedWinRate: score.estimatedWinRate,
      averageTradeValueUsd: score.averageTradeValueUsd,
      isBlacklisted: wallet.isBlacklisted
    });

    const adjustedScore = wallet.isManuallyPinned || eligibility.eligible
      ? score
      : eligibility.state === "NEEDS_MORE_DATA"
        ? { ...score, walletScore: Math.min(score.walletScore, 59), rankingLabel: "NEEDS_MORE_DATA" }
        : { ...score, walletScore: Math.min(score.walletScore, 59), rankingLabel: score.walletScore >= 40 ? "WATCHLIST" : "REJECTED" };
    const trackingStatus = wallet.isManuallyPinned
      ? "MANUAL_PINNED"
      : eligibility.eligible
        ? wallet.trackingStatus
        : eligibility.state === "NEEDS_MORE_DATA"
          ? wallet.trackingStatus === "LEARNING_ACTIVE" ? "LEARNING_ACTIVE" : "NEEDS_MORE_DATA"
          : "CANDIDATE";
    const rejectionReason = eligibility.eligible || wallet.isManuallyPinned || eligibility.state === "NEEDS_MORE_DATA" ? null : eligibility.reason;
    await trackedWalletRepository.updateRanking(wallet.id, {
      ...adjustedScore,
      trackingStatus,
      rank: wallet.rank,
      rejectionReason,
      activeSubscription: wallet.activeSubscription
    });
    if (eligibility.eligible || wallet.isManuallyPinned) {
      console.info("[WALLET_QUALIFIED]", { wallet: wallet.address, score: adjustedScore.walletScore, label: adjustedScore.rankingLabel });
    } else if (eligibility.state === "NEEDS_MORE_DATA") {
      console.info("[WALLET_NEEDS_MORE_DATA]", { wallet: wallet.address, reason: eligibility.reason, score: adjustedScore.walletScore });
    } else {
      console.info("[WALLET_REJECTED_QUALITY_GATE]", { wallet: wallet.address, reason: eligibility.reason, score: adjustedScore.walletScore });
    }
    return {
      wallet: mapTrackedWallet({ ...wallet, ...{
        walletScore: adjustedScore.walletScore,
        rankingLabel: adjustedScore.rankingLabel,
        dataQualityScore: adjustedScore.dataQualityScore,
        memeTradeCount: adjustedScore.memeTradeCount,
        profitableTradeCount: adjustedScore.profitableTradeCount,
        losingTradeCount: adjustedScore.losingTradeCount,
        estimatedAverageRoi: adjustedScore.estimatedAverageRoi,
        estimatedWinRate: adjustedScore.estimatedWinRate,
        rugExposureRatio: adjustedScore.rugExposureRatio,
        staleDays: adjustedScore.staleDays,
        parserConfidenceAvg: adjustedScore.parserConfidenceAvg,
        rejectionReason,
        trackingStatus
      } }),
      score: adjustedScore,
      eligibility
    };
  },

  async rankAllWallets() {
    const wallets = await trackedWalletRepository.eligibleForRanking();
    const ranked = [];
    for (const wallet of wallets) {
      ranked.push(await this.rankWallet(wallet));
    }
    return ranked;
  },

  async getRankings() {
    const wallets = await trackedWalletRepository.list();
    return wallets.map(mapTrackedWallet);
  }
};
