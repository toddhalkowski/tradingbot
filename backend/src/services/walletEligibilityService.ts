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
    isBlacklisted?: boolean;
  }) {
    if (input.isBlacklisted) return { eligible: false, state: "REJECTED", reason: "blacklisted wallet" };
    if (input.memeTradeCount < env.minTotalMemeTrades) {
      return {
        eligible: false,
        state: "NEEDS_MORE_DATA",
        reason: `needs more parsed meme coin trades (${input.memeTradeCount}/${env.minTotalMemeTrades})`
      };
    }
    if (input.parserConfidenceAvg <= 0) {
      return { eligible: false, state: "NEEDS_MORE_DATA", reason: "needs parser confidence from more parsed wallet activity" };
    }
    if (input.parserConfidenceAvg < env.minParsedConfidence) return { eligible: false, state: "REJECTED", reason: "parser confidence too low" };
    if (input.estimatedWinRate < env.minWinRate) return { eligible: false, state: "REJECTED", reason: "win rate below minimum" };
    if (input.staleDays !== null && input.staleDays > env.maxStaleDays) return { eligible: false, state: "REJECTED", reason: "stale wallet" };
    if ((input.averageTradeValueUsd ?? 0) < env.minAverageTradeValueUsd) return { eligible: false, state: "REJECTED", reason: "average trade value too low" };
    if (input.rugExposureRatio > env.maxRugExposureRatio) return { eligible: false, state: "REJECTED", reason: "rug exposure too high" };
    if (input.walletScore < env.minQualifiedWalletScore) return { eligible: false, state: "REJECTED", reason: `wallet score below ${env.minQualifiedWalletScore} after quality gates` };
    return { eligible: true, state: "QUALIFIED", reason: "qualified for active top wallet tracking" };
  },

  canBeLiveTracked(status: string, isBlacklisted: boolean) {
    return !isBlacklisted && (status === "ACTIVE_TOP" || status === "ACTIVE_TOP_150" || status === "MANUAL_PINNED");
  },

  canBeLearningTracked(status: string, isBlacklisted: boolean) {
    return !isBlacklisted && status === "LEARNING_ACTIVE";
  }
};
