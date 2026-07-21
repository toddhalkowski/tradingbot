import { getLearningConfig } from "../../config/learningConfig.js";
import { walletSignalPerformanceRepository } from "../../db/repositories/walletSignalPerformanceRepository.js";
import { prisma } from "../../db/client.js";
import type { TradeOutcomeAnalysis } from "./types.js";

function avg(values: number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function rate(count: number, total: number) {
  return total ? (count / total) * 100 : 0;
}

export const smartWalletFeedbackService = {
  async updateFromOutcomes(strategyConfigVersionId: string | null, outcomes: TradeOutcomeAnalysis[]) {
    const config = getLearningConfig();
    const tokenOutcomes = new Map(outcomes.map((item) => [item.tokenAddress.toLowerCase(), item]));
    const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT
        tw.id AS "walletId",
        tw.address AS "walletAddress",
        we.token_mint AS "tokenAddress",
        we.event_type AS "eventType"
      FROM wallet_events we
      JOIN tracked_wallets tw ON tw.id = we.wallet_id
      WHERE lower(we.token_mint) = ANY(${Array.from(tokenOutcomes.keys())})
        AND we.event_type IN ('BUY', 'TOKEN_BUY', 'SELL', 'TOKEN_SELL', 'MEME_BUY', 'MEME_SELL')
    `;
    const grouped = new Map<string, TradeOutcomeAnalysis[]>();
    const walletIds = new Map<string, string>();
    for (const row of rows) {
      const outcome = tokenOutcomes.get(String(row.tokenAddress).toLowerCase());
      if (!outcome) continue;
      const walletAddress = String(row.walletAddress);
      walletIds.set(walletAddress, String(row.walletId));
      grouped.set(walletAddress, [...(grouped.get(walletAddress) ?? []), outcome]);
    }
    const saved = [];
    for (const [walletAddress, walletOutcomes] of grouped) {
      const tradeCount = walletOutcomes.length;
      const winRate = rate(walletOutcomes.filter((item) => item.finalReturnPercent > 0).length, tradeCount);
      const stopLossCount = walletOutcomes.filter((item) => item.didStopOut).length;
      const falsePositiveCount = walletOutcomes.filter((item) => item.outcomeLabel === "FALSE_POSITIVE").length;
      const baseReliability = tradeCount < config.minTradesForWalletFeedback
        ? 50
        : Math.max(0, Math.min(100, 50 + (winRate - 50) * config.walletReliabilityGainRate - stopLossCount * config.walletReliabilityDecayRate * 10));
      saved.push(await walletSignalPerformanceRepository.upsert({
        walletId: walletIds.get(walletAddress) ?? null,
        walletAddress,
        strategyConfigVersionId,
        signalsContributed: tradeCount,
        paperTradesInfluenced: tradeCount,
        winRate,
        averageReturnPercent: avg(walletOutcomes.map((item) => item.finalReturnPercent)),
        averageMaxGainPercent: avg(walletOutcomes.map((item) => item.maxGainPercent)),
        averageDrawdownPercent: avg(walletOutcomes.map((item) => item.maxDrawdownPercent)),
        falsePositiveCount,
        stopLossCount,
        reliabilityScore: baseReliability,
        influenceScore: Math.min(100, tradeCount * 4 + winRate * 0.6)
      }));
    }
    return saved;
  }
};
