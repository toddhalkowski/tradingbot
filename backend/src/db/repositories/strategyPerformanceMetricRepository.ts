import { prisma } from "../client.js";
import type { LearningWindowMetric } from "../../services/learning/types.js";

function num(value: unknown) {
  if (value === null || value === undefined) return 0;
  return Number((value as { toString?: () => string }).toString ? (value as { toString: () => string }).toString() : value);
}

export function mapStrategyPerformanceMetric(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    strategyConfigVersionId: row.strategyConfigVersionId ? String(row.strategyConfigVersionId) : null,
    windowName: String(row.windowName),
    tradeCount: num(row.tradeCount),
    winRate: num(row.winRate),
    hit2xRate: num(row.hit2xRate),
    hit3xRate: num(row.hit3xRate),
    hit5xRate: num(row.hit5xRate),
    stopLossRate: num(row.stopLossRate),
    emergencyExitRate: num(row.emergencyExitRate),
    falsePositiveRate: num(row.falsePositiveRate),
    averageReturnPercent: num(row.averageReturnPercent),
    medianReturnPercent: num(row.medianReturnPercent),
    averageMaxGainPercent: num(row.averageMaxGainPercent),
    averageMaxDrawdownPercent: num(row.averageMaxDrawdownPercent),
    profitFactor: num(row.profitFactor),
    expectancyUsd: num(row.expectancyUsd),
    expectancyPercent: num(row.expectancyPercent),
    averageHoldMinutes: num(row.averageHoldMinutes),
    bestTradePercent: num(row.bestTradePercent),
    worstTradePercent: num(row.worstTradePercent),
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt)
  };
}

const selectMetric = `
  id, strategy_config_version_id AS "strategyConfigVersionId", window_name AS "windowName",
  trade_count AS "tradeCount", win_rate AS "winRate", hit_2x_rate AS "hit2xRate",
  hit_3x_rate AS "hit3xRate", hit_5x_rate AS "hit5xRate", stop_loss_rate AS "stopLossRate",
  emergency_exit_rate AS "emergencyExitRate", false_positive_rate AS "falsePositiveRate",
  average_return_percent AS "averageReturnPercent", median_return_percent AS "medianReturnPercent",
  average_max_gain_percent AS "averageMaxGainPercent", average_max_drawdown_percent AS "averageMaxDrawdownPercent",
  profit_factor AS "profitFactor", expectancy_usd AS "expectancyUsd", expectancy_percent AS "expectancyPercent",
  average_hold_minutes AS "averageHoldMinutes", best_trade_percent AS "bestTradePercent",
  worst_trade_percent AS "worstTradePercent", created_at AS "createdAt"
`;

export const strategyPerformanceMetricRepository = {
  async create(strategyConfigVersionId: string | null, metric: LearningWindowMetric) {
    const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      INSERT INTO strategy_performance_metrics (
        strategy_config_version_id, window_name, trade_count, win_rate, hit_2x_rate, hit_3x_rate,
        hit_5x_rate, stop_loss_rate, emergency_exit_rate, false_positive_rate, average_return_percent,
        median_return_percent, average_max_gain_percent, average_max_drawdown_percent, profit_factor,
        expectancy_usd, expectancy_percent, average_hold_minutes, best_trade_percent, worst_trade_percent
      )
      VALUES (
        ${strategyConfigVersionId ?? null}::uuid, ${metric.windowName}, ${metric.tradeCount}, ${metric.winRate},
        ${metric.hit2xRate}, ${metric.hit3xRate}, ${metric.hit5xRate}, ${metric.stopLossRate},
        ${metric.emergencyExitRate}, ${metric.falsePositiveRate}, ${metric.averageReturnPercent},
        ${metric.medianReturnPercent}, ${metric.averageMaxGainPercent}, ${metric.averageMaxDrawdownPercent},
        ${metric.profitFactor}, ${metric.expectancyUsd}, ${metric.expectancyPercent}, ${metric.averageHoldMinutes},
        ${metric.bestTradePercent}, ${metric.worstTradePercent}
      )
      RETURNING ${selectMetric}
    `;
    return mapStrategyPerformanceMetric(rows[0]);
  },

  async latest(strategyConfigVersionId: string) {
    const rows = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT DISTINCT ON (window_name) ${selectMetric}
       FROM strategy_performance_metrics
       WHERE strategy_config_version_id = $1::uuid
       ORDER BY window_name, created_at DESC`
      ,
      strategyConfigVersionId
    );
    return rows.map(mapStrategyPerformanceMetric).sort((a, b) => a.windowName.localeCompare(b.windowName));
  }
};
