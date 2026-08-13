import { prisma } from "../src/db/client.js";

const rows = await prisma.$queryRaw<Array<{ evaluationJson: Record<string, unknown> }>>`
  SELECT evaluation_json AS "evaluationJson"
  FROM v5_paper_decisions decision
  JOIN strategy_config_versions config ON config.id = decision.strategy_config_version_id
  WHERE config.config_json ->> 'releaseKey' = 'adaptive-breakout-risk-v5-shadow-2026-08-07-v4'
    AND decision.created_at >= now() - interval '24 hours'
  ORDER BY decision.created_at DESC
`;

const latestRows = await prisma.$queryRaw<Array<{ evaluationJson: Record<string, unknown> }>>`
  SELECT DISTINCT ON (lower(token_address)) evaluation_json AS "evaluationJson"
  FROM v5_paper_decisions decision
  JOIN strategy_config_versions config ON config.id = decision.strategy_config_version_id
  WHERE config.config_json ->> 'releaseKey' = 'adaptive-breakout-risk-v5-shadow-2026-08-07-v4'
    AND decision.created_at >= now() - interval '24 hours'
  ORDER BY lower(decision.token_address), decision.created_at DESC
`;

const operational = await prisma.$queryRaw<Array<Record<string, unknown>>>`
  SELECT
    count(*)::int AS "decisionCount",
    count(*) FILTER (WHERE decision.decision_status = 'WOULD_BUY')::int AS "wouldBuy",
    count(*) FILTER (WHERE decision.execution_status = 'FILLED')::int AS "filled",
    count(*) FILTER (WHERE decision.execution_status = 'EXECUTION_ERROR')::int AS "executionErrors",
    count(*) FILTER (WHERE decision.execution_status = 'PENDING')::int AS "pendingExecution",
    min(decision.created_at) AS "firstDecisionAt",
    max(decision.created_at) AS "lastDecisionAt"
  FROM v5_paper_decisions decision
  JOIN strategy_config_versions config ON config.id = decision.strategy_config_version_id
  WHERE config.config_json ->> 'releaseKey' = 'adaptive-breakout-risk-v5-shadow-2026-08-07-v4'
`;

const account = await prisma.$queryRaw<Array<Record<string, unknown>>>`
  SELECT account.id, account.name, account.starting_balance_usd AS "startingBalanceUsd",
    account.cash_balance_usd AS "cashBalanceUsd", account.total_equity_usd AS "equityUsd",
    account.max_position_size_usd AS "maxPositionUsd", account.max_total_exposure_usd AS "maxTotalExposureUsd",
    count(position.id) FILTER (WHERE position.status IN ('OPEN', 'PARTIALLY_CLOSED'))::int AS "openPositions",
    count(position.id) FILTER (WHERE position.status NOT IN ('OPEN', 'PARTIALLY_CLOSED'))::int AS "completedPositions"
  FROM paper_accounts account
  LEFT JOIN paper_positions position ON position.paper_account_id = account.id AND position.strategy_lane = 'V5'
  WHERE account.name = 'V5 Independent Paper Account'
  GROUP BY account.id
`;

const failed = new Map<string, number>();
const statuses = new Map<string, number>();
const singleFailure = new Map<string, number>();
const combinations = new Map<string, number>();

for (const row of rows) {
  const value = row.evaluationJson ?? {};
  const status = String(value.evaluationStatus ?? "UNKNOWN");
  statuses.set(status, (statuses.get(status) ?? 0) + 1);
  const reasons = Array.isArray(value.failed) ? value.failed.map(String).sort() : [];
  for (const reason of reasons) failed.set(reason, (failed.get(reason) ?? 0) + 1);
  if (reasons.length === 1) singleFailure.set(reasons[0], (singleFailure.get(reasons[0]) ?? 0) + 1);
  const key = reasons.join("+") || "PASSED";
  combinations.set(key, (combinations.get(key) ?? 0) + 1);
}

const sorted = (values: Map<string, number>) => [...values.entries()]
  .sort((left, right) => right[1] - left[1])
  .map(([name, count]) => ({ name, count }));

const summarizeLatest = (values: typeof latestRows) => {
  const baseline = ["baselineMarketCap", "baselineLiquidity", "baselinePairAge", "baselineTransactions"];
  const required = [
    "breakoutOnly", "persistentBreakout", "stableLiquidity", "volumeRetained", "sustainedBuyPressure",
    "pressureNotReversing", "priceNotDecelerating", "priceNotLateOrExhausted", "nonChasingEntryCombination",
    "noActiveCollapse", "supportiveRegime", "ownershipRiskPassed", "noRecentTokenLoss", "freshQuote",
    "costWithinLimit", "realisticExitLiquidity"
  ];
  const passes = (row: { evaluationJson: Record<string, unknown> }, names: string[]) => {
    const checks = row.evaluationJson.checks as Record<string, boolean> | undefined;
    return names.every((name) => checks?.[name] === true);
  };
  const baselineRows = values.filter((row) => passes(row, baseline));
  const counts = required.map((name) => ({
    name,
    pass: baselineRows.filter((row) => passes(row, [name])).length,
    fail: baselineRows.filter((row) => !passes(row, [name])).length
  }));
  return {
    uniqueTokens: values.length,
    baselineQualified: baselineRows.length,
    allRequiredPassed: baselineRows.filter((row) => passes(row, required)).length,
    requiredChecksAmongBaseline: counts,
    baselineDiagnostics: baselineRows.map((row) => {
      const value = row.evaluationJson as Record<string, any>;
      return {
        status: value.evaluationStatus,
        failed: value.failed,
        recentWindow: value.recentWindow,
        participantEvidenceMode: value.participantEvidenceMode,
        checks: value.checks
      };
    })
  };
};

console.log(JSON.stringify({
  windowHours: 24,
  evaluated: rows.length,
  operational: operational[0] ?? null,
  account: account[0] ?? null,
  statuses: sorted(statuses),
  failedChecks: sorted(failed),
  singleFailureChecks: sorted(singleFailure),
  topFailureCombinations: sorted(combinations).slice(0, 20)
  ,latestUniqueTokenFunnel: summarizeLatest(latestRows)
}, null, 2));

await prisma.$disconnect();
