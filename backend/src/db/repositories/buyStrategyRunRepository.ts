import { prisma } from "../client.js";

type DecimalLike = { toString(): string } | number | null;

function toNumber(value: DecimalLike) {
  if (value === null || value === undefined) return null;
  return Number(value.toString());
}

type BuyStrategyRunRow = {
  id: string;
  startedAt: Date;
  finishedAt: Date | null;
  evaluatedTokens: number;
  buyNowCount: number;
  strongWatchCount: number;
  watchCount: number;
  rejectedCount: number;
  errorCount: number;
  averageScore: DecimalLike;
  status: string;
  createdAt: Date;
};

function mapRun(row: BuyStrategyRunRow) {
  return {
    id: row.id,
    startedAt: row.startedAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
    evaluatedTokens: row.evaluatedTokens,
    buyNowCount: row.buyNowCount,
    strongWatchCount: row.strongWatchCount,
    watchCount: row.watchCount,
    rejectedCount: row.rejectedCount,
    errorCount: row.errorCount,
    averageScore: toNumber(row.averageScore),
    status: row.status,
    createdAt: row.createdAt.toISOString()
  };
}

export const buyStrategyRunRepository = {
  async create() {
    await prisma.$executeRaw`
      UPDATE buy_strategy_runs
      SET status = 'abandoned', finished_at = now()
      WHERE status = 'running' AND started_at < now() - interval '10 minutes'
    `;
    const rows = await prisma.$queryRaw<BuyStrategyRunRow[]>`
      INSERT INTO buy_strategy_runs (status)
      VALUES ('running')
      RETURNING
        id, started_at AS "startedAt", finished_at AS "finishedAt", evaluated_tokens AS "evaluatedTokens",
        buy_now_count AS "buyNowCount", strong_watch_count AS "strongWatchCount", watch_count AS "watchCount",
        rejected_count AS "rejectedCount", error_count AS "errorCount", average_score AS "averageScore",
        status, created_at AS "createdAt"
    `;
    return mapRun(rows[0]);
  },

  async finish(id: string, input: {
    evaluatedTokens: number;
    buyNowCount: number;
    strongWatchCount: number;
    watchCount: number;
    rejectedCount: number;
    errorCount: number;
    averageScore: number | null;
  }) {
    const rows = await prisma.$queryRaw<BuyStrategyRunRow[]>`
      UPDATE buy_strategy_runs
      SET finished_at = now(),
          evaluated_tokens = ${input.evaluatedTokens},
          buy_now_count = ${input.buyNowCount},
          strong_watch_count = ${input.strongWatchCount},
          watch_count = ${input.watchCount},
          rejected_count = ${input.rejectedCount},
          error_count = ${input.errorCount},
          average_score = ${input.averageScore},
          status = 'completed'
      WHERE id = ${id}::uuid
      RETURNING
        id, started_at AS "startedAt", finished_at AS "finishedAt", evaluated_tokens AS "evaluatedTokens",
        buy_now_count AS "buyNowCount", strong_watch_count AS "strongWatchCount", watch_count AS "watchCount",
        rejected_count AS "rejectedCount", error_count AS "errorCount", average_score AS "averageScore",
        status, created_at AS "createdAt"
    `;
    return mapRun(rows[0]);
  },

  async latest() {
    const rows = await prisma.$queryRaw<BuyStrategyRunRow[]>`
      SELECT
        id, started_at AS "startedAt", finished_at AS "finishedAt", evaluated_tokens AS "evaluatedTokens",
        buy_now_count AS "buyNowCount", strong_watch_count AS "strongWatchCount", watch_count AS "watchCount",
        rejected_count AS "rejectedCount", error_count AS "errorCount", average_score AS "averageScore",
        status, created_at AS "createdAt"
      FROM buy_strategy_runs
      ORDER BY created_at DESC
      LIMIT 1
    `;
    return rows[0] ? mapRun(rows[0]) : null;
  }
};
