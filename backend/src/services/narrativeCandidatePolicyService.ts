import { prisma } from "../db/client.js";

const MIN_COMPARABLE_TRADES = 25;
const MAX_COHORT_TRADES = 50;
const EXPLORATION_LIMIT = 10;
const MAX_NARRATIVE_LIMIT = 20;

type CohortRow = {
  narrativeBacked: boolean;
  completedTrades: bigint;
  expectancyUsd: number | null;
  averageReturnPct: number | null;
  maxDrawdownPct: number | null;
  profitableTrades: bigint;
};

export type NarrativeCohortMetrics = {
  completedTrades: number;
  expectancyUsd: number | null;
  averageReturnPct: number | null;
  maxDrawdownPct: number | null;
  winRate: number | null;
};

export type NarrativeCandidatePolicy = {
  limit: number;
  mode: "EXPLORATION" | "EXPANDED" | "NEUTRAL" | "REDUCED" | "DISABLED";
  reason: string;
  minimumComparableTrades: number;
  maximumCohortTrades: number;
  narrative: NarrativeCohortMetrics;
  regular: NarrativeCohortMetrics;
  discovery: {
    exactAssociatedTokens12h: number;
    qualifiedTokens12h: number;
    qualificationRate: number | null;
  };
};

function emptyMetrics(): NarrativeCohortMetrics {
  return {
    completedTrades: 0,
    expectancyUsd: null,
    averageReturnPct: null,
    maxDrawdownPct: null,
    winRate: null
  };
}

function mapMetrics(row?: CohortRow): NarrativeCohortMetrics {
  if (!row) return emptyMetrics();
  const completedTrades = Number(row.completedTrades);
  return {
    completedTrades,
    expectancyUsd: row.expectancyUsd === null ? null : Number(row.expectancyUsd),
    averageReturnPct: row.averageReturnPct === null ? null : Number(row.averageReturnPct),
    maxDrawdownPct: row.maxDrawdownPct === null ? null : Number(row.maxDrawdownPct),
    winRate: completedTrades ? Number(row.profitableTrades) / completedTrades : null
  };
}

export async function getNarrativeCandidatePolicy(): Promise<NarrativeCandidatePolicy> {
  const evidenceCutoff = new Date(Date.now() - 12 * 3_600_000);
  const [rows, recentNarratives] = await Promise.all([
    prisma.$queryRaw<CohortRow[]>`
    WITH active_strategy AS (
      SELECT id
      FROM strategy_config_versions
      WHERE status = 'ACTIVE'
      ORDER BY activated_at DESC NULLS LAST, created_at DESC
      LIMIT 1
    ),
    comparable_positions AS (
      SELECT
        COALESCE((signal.decision_context_json #>> '{narrative,confirmed}')::boolean, false) AS "narrativeBacked",
        position.realized_pnl_usd,
        position.realized_return_pct,
        position.max_drawdown_percent,
        row_number() OVER (
          PARTITION BY COALESCE((signal.decision_context_json #>> '{narrative,confirmed}')::boolean, false)
          ORDER BY position.closed_at DESC
        ) AS cohort_rank
      FROM paper_positions position
      JOIN buy_signals signal ON signal.id = position.buy_signal_id
      JOIN trade_feature_snapshots feature
        ON feature.paper_position_id = position.id
       AND feature.snapshot_type = 'ENTRY'
      JOIN active_strategy strategy ON strategy.id = feature.strategy_config_version_id
      WHERE position.status = 'CLOSED'
        AND position.closed_at IS NOT NULL
        AND position.realized_pnl_usd IS NOT NULL
        AND position.realized_return_pct IS NOT NULL
    )
    SELECT
      "narrativeBacked",
      count(*)::bigint AS "completedTrades",
      avg(realized_pnl_usd)::float8 AS "expectancyUsd",
      avg(realized_return_pct)::float8 AS "averageReturnPct",
      min(max_drawdown_percent)::float8 AS "maxDrawdownPct",
      count(*) FILTER (WHERE realized_pnl_usd > 0)::bigint AS "profitableTrades"
    FROM comparable_positions
    WHERE cohort_rank <= ${MAX_COHORT_TRADES}
    GROUP BY "narrativeBacked"
    `,
    prisma.xNarrativeSnapshot.findMany({
      where: {
        createdAt: { gte: evidenceCutoff },
        category: "token",
        score: { gte: 50 },
        uniqueAuthorCount: { gte: 2 },
        scamFlags: { isEmpty: true }
      },
      select: { tokenAddresses: true }
    })
  ]);
  const exactAssociatedTokens = Array.from(new Set(
    recentNarratives.flatMap((row) => row.tokenAddresses)
  ));
  const qualifiedGroups = exactAssociatedTokens.length
    ? await prisma.buySignal.groupBy({
        by: ["tokenAddress"],
        where: {
          tokenAddress: { in: exactAssociatedTokens },
          createdAt: { gte: evidenceCutoff },
          status: { not: "rejected" },
          recommendation: { not: "REJECTED_RISK" }
        }
      })
    : [];
  const discovery = {
    exactAssociatedTokens12h: exactAssociatedTokens.length,
    qualifiedTokens12h: qualifiedGroups.length,
    qualificationRate: exactAssociatedTokens.length
      ? qualifiedGroups.length / exactAssociatedTokens.length
      : null
  };
  const narrative = mapMetrics(rows.find((row) => row.narrativeBacked));
  const regular = mapMetrics(rows.find((row) => !row.narrativeBacked));
  const base = {
    minimumComparableTrades: MIN_COMPARABLE_TRADES,
    maximumCohortTrades: MAX_COHORT_TRADES,
    narrative,
    regular,
    discovery
  };

  if (
    narrative.completedTrades < MIN_COMPARABLE_TRADES ||
    regular.completedTrades < MIN_COMPARABLE_TRADES
  ) {
    return {
      ...base,
      limit: EXPLORATION_LIMIT,
      mode: "EXPLORATION",
      reason: `Collecting comparable evidence (${narrative.completedTrades}/${MIN_COMPARABLE_TRADES} narrative, ${regular.completedTrades}/${MIN_COMPARABLE_TRADES} regular).`
    };
  }

  const narrativeExpectancy = narrative.expectancyUsd ?? 0;
  const regularExpectancy = regular.expectancyUsd ?? 0;
  const narrativeReturn = narrative.averageReturnPct ?? 0;
  const regularReturn = regular.averageReturnPct ?? 0;
  const narrativeDrawdown = narrative.maxDrawdownPct ?? 0;
  const regularDrawdown = regular.maxDrawdownPct ?? 0;
  if (narrativeExpectancy < 0 && narrativeExpectancy < regularExpectancy && narrativeReturn < regularReturn) {
    return {
      ...base,
      limit: 0,
      mode: "DISABLED",
      reason: "Narrative-backed trades have negative expectancy and underperform regular discovery after a sufficient sample."
    };
  }
  if (
    narrativeExpectancy < regularExpectancy ||
    narrativeReturn < regularReturn ||
    narrativeDrawdown < regularDrawdown - 5
  ) {
    return {
      ...base,
      limit: 5,
      mode: "REDUCED",
      reason: "Narrative-backed trades underperform regular discovery on expectancy, return, or drawdown."
    };
  }
  if (
    narrativeExpectancy > 0 &&
    narrativeExpectancy > regularExpectancy &&
    narrativeReturn > regularReturn &&
    narrativeDrawdown >= regularDrawdown
  ) {
    return {
      ...base,
      limit: MAX_NARRATIVE_LIMIT,
      mode: "EXPANDED",
      reason: "Narrative-backed trades have positive expectancy and outperform regular discovery."
    };
  }
  return {
    ...base,
    limit: EXPLORATION_LIMIT,
    mode: "NEUTRAL",
    reason: "Narrative results are sufficiently sampled but do not yet justify expansion or disablement."
  };
}

export const narrativeCandidatePolicyService = {
  get: getNarrativeCandidatePolicy
};
