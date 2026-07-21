import { prisma } from "../client.js";

type DecimalLike = { toString(): string } | number | null;

export type BacktestRunRecord = {
  id: string;
  strategyVersion: string;
  ruleVersion: string | null;
  startedAt: Date | null;
  datasetRangeStart: Date | null;
  datasetRangeEnd: Date | null;
  positionCount: number;
  tradesEvaluated: number;
  avgReturnPct: DecimalLike;
  averageReturnPct: DecimalLike;
  medianReturnPct: DecimalLike;
  winRate: DecimalLike;
  maxDrawdownPct: DecimalLike;
  avgTimeToExitMinutes: DecimalLike;
  avgSlippageBps: DecimalLike;
  realizedPnlUsd: DecimalLike;
  opportunityCostAvgPct: DecimalLike;
  reportJson: unknown;
  status: string;
  errorMessage: string | null;
  createdAt: Date;
  finishedAt: Date | null;
};

function numberOrNull(value: DecimalLike) {
  if (value === null || value === undefined) return null;
  return Number(value.toString());
}

export function mapBacktestRun(row: BacktestRunRecord) {
  return {
    id: row.id,
    strategyVersion: row.strategyVersion,
    ruleVersion: row.ruleVersion,
    startedAt: row.startedAt?.toISOString() ?? null,
    datasetRangeStart: row.datasetRangeStart?.toISOString() ?? null,
    datasetRangeEnd: row.datasetRangeEnd?.toISOString() ?? null,
    positionCount: row.positionCount,
    tradesEvaluated: row.tradesEvaluated,
    avgReturnPct: numberOrNull(row.avgReturnPct),
    averageReturnPct: numberOrNull(row.averageReturnPct),
    medianReturnPct: numberOrNull(row.medianReturnPct),
    winRate: numberOrNull(row.winRate),
    maxDrawdownPct: numberOrNull(row.maxDrawdownPct),
    avgTimeToExitMinutes: numberOrNull(row.avgTimeToExitMinutes),
    avgSlippageBps: numberOrNull(row.avgSlippageBps),
    realizedPnlUsd: numberOrNull(row.realizedPnlUsd),
    opportunityCostAvgPct: numberOrNull(row.opportunityCostAvgPct),
    reportJson: row.reportJson,
    status: row.status,
    errorMessage: row.errorMessage,
    createdAt: row.createdAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null
  };
}

const selectBacktestRun = `
  id,
  strategy_version AS "strategyVersion",
  rule_version AS "ruleVersion",
  started_at AS "startedAt",
  dataset_range_start AS "datasetRangeStart",
  dataset_range_end AS "datasetRangeEnd",
  position_count AS "positionCount",
  trades_evaluated AS "tradesEvaluated",
  avg_return_pct AS "avgReturnPct",
  average_return_pct AS "averageReturnPct",
  median_return_pct AS "medianReturnPct",
  win_rate AS "winRate",
  max_drawdown_pct AS "maxDrawdownPct",
  avg_time_to_exit_minutes AS "avgTimeToExitMinutes",
  avg_slippage_bps AS "avgSlippageBps",
  realized_pnl_usd AS "realizedPnlUsd",
  opportunity_cost_avg_pct AS "opportunityCostAvgPct",
  report_json AS "reportJson",
  status,
  error_message AS "errorMessage",
  created_at AS "createdAt",
  finished_at AS "finishedAt"
`;

export const backtestRunRepository = {
  async createQueued(strategyVersion: string, input?: { datasetRangeStart?: Date; datasetRangeEnd?: Date }) {
    const rows = await prisma.$queryRawUnsafe<BacktestRunRecord[]>(
      `INSERT INTO backtest_runs (strategy_version, rule_version, started_at, dataset_range_start, dataset_range_end, status)
       VALUES ($1, $1, now(), $2, $3, 'queued')
       RETURNING ${selectBacktestRun}`,
      strategyVersion,
      input?.datasetRangeStart ?? null,
      input?.datasetRangeEnd ?? null
    );
    return mapBacktestRun(rows[0]);
  },

  async finish(
    id: string,
    input: {
      positionCount: number;
      averageReturnPct: number | null;
      medianReturnPct: number | null;
      winRate: number | null;
      maxDrawdownPct: number | null;
      avgTimeToExitMinutes?: number | null;
      avgSlippageBps?: number | null;
      realizedPnlUsd?: number | null;
      opportunityCostAvgPct?: number | null;
      reportJson: unknown;
    }
  ) {
    const rows = await prisma.$queryRaw<BacktestRunRecord[]>`
      UPDATE backtest_runs
      SET status = 'completed',
          position_count = ${input.positionCount},
          trades_evaluated = ${input.positionCount},
          avg_return_pct = ${input.averageReturnPct},
          average_return_pct = ${input.averageReturnPct},
          median_return_pct = ${input.medianReturnPct},
          win_rate = ${input.winRate},
          max_drawdown_pct = ${input.maxDrawdownPct},
          avg_time_to_exit_minutes = ${input.avgTimeToExitMinutes ?? null},
          avg_slippage_bps = ${input.avgSlippageBps ?? null},
          realized_pnl_usd = ${input.realizedPnlUsd ?? null},
          opportunity_cost_avg_pct = ${input.opportunityCostAvgPct ?? null},
          report_json = ${JSON.stringify(input.reportJson)}::jsonb,
          finished_at = now()
      WHERE id = ${id}::uuid
      RETURNING
        id, strategy_version AS "strategyVersion", rule_version AS "ruleVersion", started_at AS "startedAt",
        dataset_range_start AS "datasetRangeStart", dataset_range_end AS "datasetRangeEnd",
        position_count AS "positionCount", trades_evaluated AS "tradesEvaluated",
        avg_return_pct AS "avgReturnPct", average_return_pct AS "averageReturnPct",
        median_return_pct AS "medianReturnPct", win_rate AS "winRate", max_drawdown_pct AS "maxDrawdownPct",
        avg_time_to_exit_minutes AS "avgTimeToExitMinutes", avg_slippage_bps AS "avgSlippageBps",
        realized_pnl_usd AS "realizedPnlUsd", opportunity_cost_avg_pct AS "opportunityCostAvgPct",
        report_json AS "reportJson", status, error_message AS "errorMessage",
        created_at AS "createdAt", finished_at AS "finishedAt"
    `;
    return rows[0] ? mapBacktestRun(rows[0]) : null;
  },

  async fail(id: string, errorMessage: string) {
    await prisma.$executeRaw`
      UPDATE backtest_runs
      SET status = 'failed',
          error_message = ${errorMessage},
          finished_at = now()
      WHERE id = ${id}::uuid
    `;
  },

  async findById(id: string) {
    const rows = await prisma.$queryRawUnsafe<BacktestRunRecord[]>(
      `SELECT ${selectBacktestRun}
       FROM backtest_runs
       WHERE id = $1::uuid
       LIMIT 1`,
      id
    );
    return rows[0] ? mapBacktestRun(rows[0]) : null;
  },

  async latest(limit = 10) {
    const rows = await prisma.$queryRawUnsafe<BacktestRunRecord[]>(
      `SELECT ${selectBacktestRun}
       FROM backtest_runs
       ORDER BY created_at DESC
       LIMIT $1`,
      limit
    );
    return rows.map(mapBacktestRun);
  }
};
