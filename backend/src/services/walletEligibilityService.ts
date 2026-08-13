import { env } from "../config/env.js";

export const walletEligibilityService = {
  canBeRanked(input: {
    walletScore: number;
    memeTradeCount: number;
    parserConfidenceAvg: number;
    staleDays: number | null;
    rugExposureRatio: number;
    estimatedWinRate: number;
    averageTradeValueUsd: number | null;
    estimatedRealizedPnl?: number | null;
    measuredTokenOutcomes?: number;
    sampleAdjustedConfidence?: number;
    verifiedMemeTrades?: number;
    verifiedMemeTrades7d?: number;
    memeTradeShare?: number;
    activeDays7d?: number;
    memeActivityAgeHours?: number | null;
    distinctOutcomeTokens?: number;
    profitFactor?: number | null;
    topTokenProfitShare?: number | null;
    topTokenTradeShare?: number | null;
    medianHoldMinutes?: number | null;
    closedWithin24hRate?: number | null;
    extremePumpEntryRatio?: number | null;
    lateEntryRatio?: number | null;
    lateExitRatio?: number | null;
    providerHealthy?: boolean;
    isBlacklisted?: boolean;
  }) {
    if (input.isBlacklisted) return { eligible: false, state: "REJECTED", reason: "blacklisted wallet" };
    if (input.providerHealthy === false) {
      return { eligible: false, state: "NEEDS_MORE_DATA", reason: "wallet provider polling is stale or unavailable" };
    }
    if ((input.memeTradeShare ?? 0) < env.minVerifiedMemeTradeShare) return { eligible: false, state: "REJECTED", reason: "less than 70% of measured activity is verified Solana meme-coin trading" };
    if ((input.verifiedMemeTrades ?? 0) < env.minVerifiedMemeTrades) {
      return {
        eligible: false,
        state: "NEEDS_MORE_DATA",
        reason: `needs more verified meme-coin trades (${input.verifiedMemeTrades ?? 0}/${env.minVerifiedMemeTrades})`
      };
    }
    if ((input.memeActivityAgeHours ?? Infinity) > env.maxQualifiedMemeActivityAgeHours) return { eligible: false, state: "REJECTED", reason: "no verified meme-coin activity within 48 hours" };
    if ((input.activeDays7d ?? 0) < env.minWalletActiveDays7d) return { eligible: false, state: "NEEDS_MORE_DATA", reason: "active on fewer than 3 of the last 7 days" };
    if (input.parserConfidenceAvg <= 0) {
      return { eligible: false, state: "NEEDS_MORE_DATA", reason: "needs parser confidence from more parsed wallet activity" };
    }
    if (input.parserConfidenceAvg < env.minParsedConfidence) return { eligible: false, state: "REJECTED", reason: "parser confidence too low" };
    if (input.estimatedWinRate < env.minWinRate) return { eligible: false, state: "REJECTED", reason: "win rate below minimum" };
    if ((input.estimatedRealizedPnl ?? 0) <= 0) {
      return { eligible: false, state: "NEEDS_MORE_DATA", reason: "positive net realized profitability has not been demonstrated" };
    }
    if ((input.measuredTokenOutcomes ?? 0) < env.minCompletedWalletOutcomes) {
      return { eligible: false, state: "NEEDS_MORE_DATA", reason: `needs at least ${env.minCompletedWalletOutcomes} completed token-level outcomes` };
    }
    if ((input.distinctOutcomeTokens ?? 0) < env.minDistinctWalletOutcomeTokens) return { eligible: false, state: "NEEDS_MORE_DATA", reason: "needs completed outcomes across at least 5 different meme coins" };
    if ((input.profitFactor ?? 0) < env.minWalletProfitFactor) return { eligible: false, state: "REJECTED", reason: "cost-adjusted profit factor is below 1.2" };
    if ((input.sampleAdjustedConfidence ?? 0) < env.minWalletSampleAdjustedConfidence) {
      return { eligible: false, state: "NEEDS_MORE_DATA", reason: "sample-adjusted confidence is below the qualification minimum" };
    }
    if (input.staleDays !== null && input.staleDays > env.maxStaleDays) return { eligible: false, state: "REJECTED", reason: "stale wallet" };
    if ((input.averageTradeValueUsd ?? 0) < env.minAverageTradeValueUsd) return { eligible: false, state: "REJECTED", reason: "average trade value too low" };
    if (input.rugExposureRatio > env.maxRugExposureRatio) return { eligible: false, state: "REJECTED", reason: "rug exposure too high" };
    if ((input.topTokenProfitShare ?? 1) > env.maxWalletTopTokenProfitShare) return { eligible: false, state: "REJECTED", reason: "too much profit depends on one token" };
    if ((input.topTokenTradeShare ?? 1) > env.maxWalletTopTokenTradeShare) return { eligible: false, state: "REJECTED", reason: "trading activity is too concentrated in one token" };
    if ((input.medianHoldMinutes ?? Infinity) < env.minWalletMedianHoldMinutes || (input.medianHoldMinutes ?? Infinity) > env.maxWalletMedianHoldMinutes) return { eligible: false, state: "REJECTED", reason: "median holding time is outside the meme-day-trader range" };
    if ((input.closedWithin24hRate ?? 0) < env.minWalletClosedWithin24hRate) return { eligible: false, state: "REJECTED", reason: "too few positions are closed within 24 hours" };
    if ((input.extremePumpEntryRatio ?? 1) > env.maxWalletExtremePumpEntryRatio) return { eligible: false, state: "REJECTED", reason: "repeatedly enters after extreme short-term pumps" };
    if ((input.lateEntryRatio ?? 1) > env.maxWalletLateEntryRatio) return { eligible: false, state: "REJECTED", reason: "too many meme-coin entries are late" };
    if ((input.lateExitRatio ?? 1) > env.maxWalletLateExitRatio) return { eligible: false, state: "REJECTED", reason: "too many exits occur after liquidity deterioration" };
    if (input.walletScore < env.minQualifiedWalletScore) return { eligible: false, state: "REJECTED", reason: `wallet score below ${env.minQualifiedWalletScore} after quality gates` };
    return { eligible: true, state: "QUALIFIED", reason: "qualified for active top wallet tracking" };
  },

  canBeLearningCandidate(input: {
    verifiedMemeTrades7d: number;
    memeActivityAgeHours: number | null;
    parserConfidenceAvg: number | null;
    rugExposureRatio: number;
    globalProviderOnline: boolean;
    isBlacklisted: boolean;
    obviousAbuse: boolean;
  }) {
    if (!input.globalProviderOnline) return { eligible: false, reason: "Helius is globally unavailable" };
    if (input.isBlacklisted) return { eligible: false, reason: "blacklisted wallet" };
    if (input.obviousAbuse) return { eligible: false, reason: "obvious abusive or coordinated wallet behavior" };
    if ((input.memeActivityAgeHours ?? Infinity) > env.maxLearningMemeActivityAgeHours) return { eligible: false, reason: "no verified meme-coin activity within 72 hours" };
    if (input.verifiedMemeTrades7d < 1) return { eligible: false, reason: "no verified meme trades in the last 7 days" };
    if (input.parserConfidenceAvg !== null && input.parserConfidenceAvg < env.minParsedConfidence) return { eligible: false, reason: "parser confidence too low" };
    if (input.rugExposureRatio > env.maxRugExposureRatio) return { eligible: false, reason: "rug exposure too high" };
    return { eligible: true, reason: "credible meme-trader bootstrap candidate; evidence collection only" };
  },

  canBeLiveTracked(status: string, isBlacklisted: boolean) {
    // V3 influence boundary: only fully qualified active wallets may affect
    // opportunity scoring or trigger an active buy evaluation. Manual wallets
    // remain pollable, but pinning must never bypass qualification.
    return !isBlacklisted && status === "QUALIFIED_ACTIVE";
  },

  canBeLearningTracked(status: string, isBlacklisted: boolean) {
    return !isBlacklisted && (status === "LEARNING_POLL" || status === "QUALIFIED_SHADOW");
  },

  canBePolled(status: string, isBlacklisted: boolean) {
    return !isBlacklisted && ["LEARNING_POLL", "QUALIFIED_SHADOW", "QUALIFIED_ACTIVE", "MANUAL_PINNED"].includes(status);
  }
};
