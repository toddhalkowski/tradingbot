import { prisma } from "../client.js";

function n(value: unknown) {
  if (value === null || value === undefined) return 0;
  return Number((value as { toString?: () => string }).toString ? (value as { toString: () => string }).toString() : value);
}

function mapRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    strategyConfigVersionId: row.strategyConfigVersionId ? String(row.strategyConfigVersionId) : null,
    featureName: String(row.featureName),
    featureBucket: String(row.featureBucket),
    tradeCount: n(row.tradeCount),
    winRate: n(row.winRate),
    hit2xRate: n(row.hit2xRate),
    averageReturnPercent: n(row.averageReturnPercent),
    averageMaxGainPercent: n(row.averageMaxGainPercent),
    averageMaxDrawdownPercent: n(row.averageMaxDrawdownPercent),
    stopLossRate: n(row.stopLossRate),
    falsePositiveRate: n(row.falsePositiveRate),
    contributionScore: n(row.contributionScore),
    confidenceScore: n(row.confidenceScore),
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt)
  };
}

const selectStats = `
  id, strategy_config_version_id AS "strategyConfigVersionId", feature_name AS "featureName",
  feature_bucket AS "featureBucket", trade_count AS "tradeCount", win_rate AS "winRate",
  hit_2x_rate AS "hit2xRate", average_return_percent AS "averageReturnPercent",
  average_max_gain_percent AS "averageMaxGainPercent", average_max_drawdown_percent AS "averageMaxDrawdownPercent",
  stop_loss_rate AS "stopLossRate", false_positive_rate AS "falsePositiveRate",
  contribution_score AS "contributionScore", confidence_score AS "confidenceScore", updated_at AS "updatedAt"
`;

export const featurePerformanceStatsRepository = {
  async upsert(input: {
    strategyConfigVersionId: string | null;
    featureName: string;
    featureBucket: string;
    tradeCount: number;
    winRate: number;
    hit2xRate: number;
    averageReturnPercent: number;
    averageMaxGainPercent: number;
    averageMaxDrawdownPercent: number;
    stopLossRate: number;
    falsePositiveRate: number;
    contributionScore: number;
    confidenceScore: number;
  }) {
    const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      INSERT INTO feature_performance_stats (
        strategy_config_version_id, feature_name, feature_bucket, trade_count, win_rate, hit_2x_rate,
        average_return_percent, average_max_gain_percent, average_max_drawdown_percent, stop_loss_rate,
        false_positive_rate, contribution_score, confidence_score
      )
      VALUES (
        ${input.strategyConfigVersionId ?? null}::uuid, ${input.featureName}, ${input.featureBucket},
        ${input.tradeCount}, ${input.winRate}, ${input.hit2xRate}, ${input.averageReturnPercent},
        ${input.averageMaxGainPercent}, ${input.averageMaxDrawdownPercent}, ${input.stopLossRate},
        ${input.falsePositiveRate}, ${input.contributionScore}, ${input.confidenceScore}
      )
      ON CONFLICT (strategy_config_version_id, feature_name, feature_bucket) DO UPDATE SET
        trade_count = EXCLUDED.trade_count,
        win_rate = EXCLUDED.win_rate,
        hit_2x_rate = EXCLUDED.hit_2x_rate,
        average_return_percent = EXCLUDED.average_return_percent,
        average_max_gain_percent = EXCLUDED.average_max_gain_percent,
        average_max_drawdown_percent = EXCLUDED.average_max_drawdown_percent,
        stop_loss_rate = EXCLUDED.stop_loss_rate,
        false_positive_rate = EXCLUDED.false_positive_rate,
        contribution_score = EXCLUDED.contribution_score,
        confidence_score = EXCLUDED.confidence_score,
        updated_at = now()
      RETURNING ${selectStats}
    `;
    return mapRow(rows[0]);
  },

  async list(limit = 100, strategyConfigVersionId?: string) {
    const rows = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT ${selectStats}
       FROM feature_performance_stats
       WHERE ($2::uuid IS NULL OR strategy_config_version_id = $2::uuid)
       ORDER BY contribution_score DESC, trade_count DESC
       LIMIT $1`,
      Math.min(limit, 500),
      strategyConfigVersionId ?? null
    );
    return rows.map(mapRow);
  }
};
