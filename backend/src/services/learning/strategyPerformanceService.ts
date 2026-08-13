import { strategyPerformanceMetricRepository } from "../../db/repositories/strategyPerformanceMetricRepository.js";
import type { LearningWindowMetric, TradeOutcomeAnalysis } from "./types.js";

function avg(values: number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function median(values: number[]) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function rate(count: number, total: number) {
  return total ? (count / total) * 100 : 0;
}

export function calculateWindowMetric(windowName: string, outcomes: TradeOutcomeAnalysis[]): LearningWindowMetric {
  const tradeCount = outcomes.length;
  const returns = outcomes.map((item) => item.finalReturnPercent);
  const gains = outcomes.map((item) => item.maxGainPercent);
  const drawdowns = outcomes.map((item) => item.maxDrawdownPercent);
  const winners = outcomes.filter((item) => item.finalReturnPercent > 0);
  const losers = outcomes.filter((item) => item.finalReturnPercent < 0);
  const grossWin = winners.reduce((sum, item) => sum + item.realizedPnlUsd, 0);
  const grossLoss = Math.abs(losers.reduce((sum, item) => sum + item.realizedPnlUsd, 0));
  return {
    windowName,
    tradeCount,
    winRate: rate(winners.length, tradeCount),
    hit2xRate: rate(outcomes.filter((item) => item.didHit2x).length, tradeCount),
    hit3xRate: rate(outcomes.filter((item) => item.didHit3x).length, tradeCount),
    hit5xRate: rate(outcomes.filter((item) => item.didHit5x).length, tradeCount),
    stopLossRate: rate(outcomes.filter((item) => item.didStopOut).length, tradeCount),
    emergencyExitRate: rate(outcomes.filter((item) => item.didEmergencyExit).length, tradeCount),
    falsePositiveRate: rate(outcomes.filter((item) => item.outcomeLabel === "FALSE_POSITIVE").length, tradeCount),
    averageReturnPercent: avg(returns),
    medianReturnPercent: median(returns),
    averageMaxGainPercent: avg(gains),
    averageMaxDrawdownPercent: avg(drawdowns),
    profitFactor: grossLoss ? grossWin / grossLoss : grossWin > 0 ? grossWin : 0,
    expectancyUsd: avg(outcomes.map((item) => item.realizedPnlUsd)),
    expectancyPercent: avg(returns),
    averageHoldMinutes: avg(outcomes.map((item) => item.holdTimeMinutes)),
    bestTradePercent: returns.length ? Math.max(...returns) : 0,
    worstTradePercent: returns.length ? Math.min(...returns) : 0
  };
}

export const strategyPerformanceService = {
  calculateWindows(outcomes: TradeOutcomeAnalysis[], windows: number[]) {
    const sorted = [...outcomes].sort((a, b) => {
      const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return aTime - bTime || a.paperPositionId.localeCompare(b.paperPositionId);
    });
    return [
      ...windows.map((size) => calculateWindowMetric(`last_${size}`, sorted.slice(-size))),
      calculateWindowMetric("all_time", sorted)
    ];
  },

  async persistWindows(strategyConfigVersionId: string | null, metrics: LearningWindowMetric[]) {
    return Promise.all(metrics.map((metric) => strategyPerformanceMetricRepository.create(strategyConfigVersionId, metric)));
  }
};
