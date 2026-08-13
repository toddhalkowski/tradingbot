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
    const outcomeByPosition = new Map(outcomes.map((item) => [item.paperPositionId, item]));
    const positionIds = Array.from(outcomeByPosition.keys());
    if (!positionIds.length) return [];
    const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT
        c.wallet_id AS "walletId", c.wallet_address AS "walletAddress",
        c.id AS "signalId", o.paper_position_id::text AS "paperPositionId",
        c.wallet_state_at_signal AS "walletStateAtSignal"
      FROM wallet_edge_calls c
      JOIN paper_positions p ON lower(p.token_address)=lower(c.token_address)
        AND p.entry_ts >= c.signal_at AND p.entry_ts <= c.signal_at + interval '2 hours'
      JOIN trade_outcomes o ON o.paper_position_id=p.id
      WHERE o.paper_position_id::text = ANY(${positionIds})
        AND c.cohort_version='prospective-wallet-edge-v1'
    `;
    const grouped = new Map<string, Map<string, TradeOutcomeAnalysis>>();
    const uniqueSignals = new Map<string, Set<string>>();
    const activeMatches = new Map<string, Set<string>>();
    const walletIds = new Map<string, string>();
    for (const row of rows) {
      const outcome = outcomeByPosition.get(String(row.paperPositionId));
      if (!outcome) continue;
      const walletAddress = String(row.walletAddress);
      walletIds.set(walletAddress, String(row.walletId));
      const matches = grouped.get(walletAddress) ?? new Map<string, TradeOutcomeAnalysis>();
      matches.set(outcome.paperPositionId, outcome);
      grouped.set(walletAddress, matches);
      const signals = uniqueSignals.get(walletAddress) ?? new Set<string>(); signals.add(String(row.signalId)); uniqueSignals.set(walletAddress, signals);
      if (String(row.walletStateAtSignal) === "QUALIFIED_ACTIVE") {
        const active = activeMatches.get(walletAddress) ?? new Set<string>(); active.add(outcome.paperPositionId); activeMatches.set(walletAddress, active);
      }
    }
    const saved = [];
    for (const [walletAddress, outcomeMap] of grouped) {
      const walletOutcomes = Array.from(outcomeMap.values());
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
        paperTradesInfluenced: activeMatches.get(walletAddress)?.size ?? 0,
        winRate,
        averageReturnPercent: avg(walletOutcomes.map((item) => item.finalReturnPercent)),
        averageMaxGainPercent: avg(walletOutcomes.map((item) => item.maxGainPercent)),
        averageDrawdownPercent: avg(walletOutcomes.map((item) => item.maxDrawdownPercent)),
        falsePositiveCount,
        stopLossCount,
        reliabilityScore: baseReliability,
        influenceScore: Math.min(100, (activeMatches.get(walletAddress)?.size ?? 0) * 4 + winRate * 0.6),
        evidenceVersion: "prospective-wallet-edge-v1",
        auditOnly: false,
        uniqueSignalCount: uniqueSignals.get(walletAddress)?.size ?? 0,
        matchedEntryCount: tradeCount
      }));
    }
    return saved;
  }
};
