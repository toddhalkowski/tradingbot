import { env } from "../config/env.js";
import type { TrackedWalletRecord } from "../db/repositories/trackedWalletRepository.js";

export type WalletScoreInput = {
  wallet: TrackedWalletRecord;
  memeTradeCount: number;
  profitableTradeCount: number;
  losingTradeCount: number;
  averageTradeValueUsd: number | null;
  averageParserConfidence: number | null;
  latestEventAt: Date | null;
  rugExposureRatio: number | null;
};

function clamp(value: number, min = 0, max = 100) {
  return Math.max(min, Math.min(max, value));
}

function daysSince(date: Date | null) {
  if (!date) return null;
  return Math.max(0, Math.floor((Date.now() - date.getTime()) / 86_400_000));
}

function labelForScore(score: number) {
  if (score >= 90) return "ELITE";
  if (score >= 80) return "STRONG";
  if (score >= env.minQualifiedWalletScore) return "GOOD";
  if (score >= 55) return "WATCHLIST";
  if (score >= 40) return "WATCHLIST";
  return "REJECTED";
}

function positiveScore(value: number, divisor: number, max: number) {
  return clamp(value / divisor, 0, max);
}

export const walletScoreCalculator = {
  calculate(input: WalletScoreInput) {
    // A neutral Beta prior prevents one or two apparent wins from producing an
    // elite reputation before the wallet has a meaningful measured history.
    const measuredOutcomes = input.profitableTradeCount + input.losingTradeCount;
    const bayesianWins = input.profitableTradeCount + 2;
    const bayesianTrials = measuredOutcomes + 4;
    const winRate = bayesianTrials > 0 ? (bayesianWins / bayesianTrials) * 100 : 50;
    const averageRoi = input.wallet.estimatedAverageRoi ? Number(input.wallet.estimatedAverageRoi.toString()) : Number(input.wallet.averageRoi?.toString() ?? 0);
    const realizedPnl = Number(input.wallet.estimatedRealizedPnl?.toString() ?? input.wallet.realizedPnl?.toString() ?? 0);
    const unrealizedPnl = Number(input.wallet.estimatedUnrealizedPnl?.toString() ?? input.wallet.unrealizedPnl?.toString() ?? 0);
    const staleDays = daysSince(input.latestEventAt ?? input.wallet.lastSeenAt);
    const parserConfidence = input.averageParserConfidence ?? input.wallet.parserConfidenceAvg ?? input.wallet.confidenceScore ?? 0;
    const rugExposureRatio = input.rugExposureRatio ?? Number(input.wallet.rugExposureRatio?.toString() ?? 0);

    const profitabilityScore = clamp(
      positiveScore(realizedPnl, 200, 10) +
      positiveScore(unrealizedPnl, 200, 5) +
      positiveScore(averageRoi, 4, 10),
      0,
      25
    );
    const winRateScore = clamp((winRate / 100) * 15, 0, 15);
    const earlyEntryScore = input.averageTradeValueUsd && input.averageTradeValueUsd >= env.minAverageTradeValueUsd ? 15 : 0;
    const consistencyScore = clamp((input.memeTradeCount / Math.max(env.minTotalMemeTrades * 2, 1)) * 15, 0, 15);
    const activityScore = staleDays === null ? 0 : clamp(10 - (staleDays / env.maxStaleDays) * 10, 0, 10);
    const riskDisciplineScore = clamp(10 - (rugExposureRatio / Math.max(env.maxRugExposureRatio, 0.01)) * 10, 0, 10);
    const dataQualityScore = clamp(((parserConfidence / 100) * 7) + Math.min(input.memeTradeCount / env.minTotalMemeTrades, 1) * 3, 0, 10);

    let penalties = 0;
    if (rugExposureRatio > env.maxRugExposureRatio) penalties += Math.min(25, Math.round((rugExposureRatio - env.maxRugExposureRatio) * 50) + 10);
    if (parserConfidence < env.minParsedConfidence) penalties += Math.min(20, env.minParsedConfidence - parserConfidence);
    if (staleDays !== null && staleDays > env.maxStaleDays) penalties += Math.min(20, staleDays - env.maxStaleDays + 10);
    if (input.memeTradeCount < env.minTotalMemeTrades) penalties += Math.min(35, (env.minTotalMemeTrades - input.memeTradeCount) * 5);
    if ((input.averageTradeValueUsd ?? 0) < env.minAverageTradeValueUsd) penalties += 10;
    if (input.memeTradeCount === 0) penalties += 30;

    const walletScore = Math.round(clamp(
      profitabilityScore +
      winRateScore +
      earlyEntryScore +
      activityScore +
      consistencyScore +
      riskDisciplineScore +
      dataQualityScore -
      penalties
    ));

    return {
      walletScore,
      rankingLabel: labelForScore(walletScore),
      dataQualityScore: Math.round(dataQualityScore * 10),
      memeTradeCount: input.memeTradeCount,
      profitableTradeCount: input.profitableTradeCount,
      losingTradeCount: input.losingTradeCount,
      estimatedAverageRoi: averageRoi,
      estimatedWinRate: winRate,
      sampleAdjustedConfidence: Math.round(clamp(
        (Math.min(measuredOutcomes, 30) / 30) * 70 + (parserConfidence / 100) * 30
      )),
      averageTradeValueUsd: input.averageTradeValueUsd,
      rugExposureRatio,
      staleDays,
      parserConfidenceAvg: Math.round(parserConfidence),
      enoughData: input.memeTradeCount >= env.minTotalMemeTrades && parserConfidence >= env.minParsedConfidence
    };
  }
};
