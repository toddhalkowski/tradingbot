import { prisma } from "../src/db/client.js";

const numberValue = (value: { toString(): string } | number | null | undefined) =>
  value === null || value === undefined ? 0 : Number(value.toString());

const median = (values: number[]) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

const [positions, outcomes, versions] = await Promise.all([
  prisma.paperPosition.findMany({
    where: { status: { not: "OPEN" } },
    include: { buySignal: true },
    orderBy: { entryTs: "asc" }
  }),
  prisma.tradeOutcome.findMany(),
  prisma.strategyConfigVersion.findMany({ orderBy: { version: "asc" } })
]);

const outcomesByPosition = new Map(outcomes.map((outcome) => [outcome.paperPositionId, outcome]));
const versionsById = new Map(versions.map((version) => [version.id, version]));
const activeVersion = versions.find((version) => version.status === "ACTIVE") ?? versions.at(-1);

type Row = {
  id: string;
  symbol: string;
  tokenAddress: string;
  entryTs: Date;
  closedAt: Date | null;
  returnPct: number;
  pnlUsd: number;
  maxGainPct: number;
  maxDrawdownPct: number;
  tp1Hit: boolean;
  exitReason: string;
  setupType: string;
  strategyVersion: string;
  liquidityCollapse: boolean;
  exitTooLate: boolean;
  exitTooEarly: boolean;
};

const rows: Row[] = positions.map((position) => {
  const outcome = outcomesByPosition.get(position.id);
  const version = outcome?.strategyConfigVersionId
    ? versionsById.get(outcome.strategyConfigVersionId)
    : undefined;
  return {
    id: position.id,
    symbol: position.tokenSymbol ?? "UNKNOWN",
    tokenAddress: position.tokenAddress,
    entryTs: position.entryTs,
    closedAt: position.closedAt,
    returnPct: outcome ? numberValue(outcome.finalReturnPercent) : numberValue(position.realizedReturnPct),
    pnlUsd: outcome ? numberValue(outcome.realizedPnlUsd) : numberValue(position.realizedPnlUsd),
    maxGainPct: outcome ? numberValue(outcome.maxGainPercent) : numberValue(position.maxGainPercent),
    maxDrawdownPct: outcome ? numberValue(outcome.maxDrawdownPercent) : numberValue(position.maxDrawdownPercent),
    tp1Hit: position.tp1Hit,
    exitReason: outcome?.exitReason ?? position.exitReason ?? "UNKNOWN",
    setupType: position.buySignal?.setupType ?? "UNKNOWN",
    strategyVersion: version ? `v${version.version} ${version.name}` : "unlabeled/legacy",
    liquidityCollapse: outcome?.didLiquidityCollapse ?? /LIQUIDITY/i.test(position.exitReason ?? ""),
    exitTooLate: outcome?.wasExitTooLate ?? false,
    exitTooEarly: outcome?.wasExitTooEarly ?? false
  };
});

function summarize(cohort: Row[]) {
  const returns = cohort.map((row) => row.returnPct);
  const winners = cohort.filter((row) => row.returnPct > 0);
  const gainSurrenders = cohort.filter((row) => row.maxGainPct >= 25 && row.returnPct < 0);
  const retained = cohort
    .filter((row) => row.maxGainPct > 0)
    .map((row) => Math.max(-2, Math.min(2, row.returnPct / row.maxGainPct)) * 100);
  const exitReasons = Object.entries(cohort.reduce<Record<string, number>>((acc, row) => {
    acc[row.exitReason] = (acc[row.exitReason] ?? 0) + 1;
    return acc;
  }, {})).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const setups = Object.entries(cohort.reduce<Record<string, number>>((acc, row) => {
    acc[row.setupType] = (acc[row.setupType] ?? 0) + 1;
    return acc;
  }, {})).sort((a, b) => b[1] - a[1]);
  return {
    count: cohort.length,
    wins: winners.length,
    winRatePct: cohort.length ? winners.length / cohort.length * 100 : 0,
    averageReturnPct: cohort.length ? returns.reduce((sum, value) => sum + value, 0) / cohort.length : 0,
    medianReturnPct: median(returns),
    totalPnlUsd: cohort.reduce((sum, row) => sum + row.pnlUsd, 0),
    averageMaxGainPct: cohort.length ? cohort.reduce((sum, row) => sum + row.maxGainPct, 0) / cohort.length : 0,
    averageMaxDrawdownPct: cohort.length ? cohort.reduce((sum, row) => sum + row.maxDrawdownPct, 0) / cohort.length : 0,
    averageGainRetainedPct: retained.length ? retained.reduce((sum, value) => sum + value, 0) / retained.length : 0,
    tp1HitRatePct: cohort.length ? cohort.filter((row) => row.tp1Hit).length / cohort.length * 100 : 0,
    gainsAbove25FinishedNegative: gainSurrenders.length,
    liquidityCollapses: cohort.filter((row) => row.liquidityCollapse).length,
    exitsMarkedTooLate: cohort.filter((row) => row.exitTooLate).length,
    exitsMarkedTooEarly: cohort.filter((row) => row.exitTooEarly).length,
    exitReasons,
    setups
  };
}

const byVersion = Object.fromEntries(
  Array.from(new Set(rows.map((row) => row.strategyVersion)))
    .map((version) => [version, summarize(rows.filter((row) => row.strategyVersion === version))])
);
const activationTime = activeVersion?.activatedAt ?? activeVersion?.createdAt ?? new Date(0);
const beforeActive = rows.filter((row) => row.entryTs < activationTime);
const sinceActive = rows.filter((row) => row.entryTs >= activationTime);
const recent25 = rows.slice(-25);
const previous = rows.slice(0, -25);
const labeledRows = rows.filter((row) => row.strategyVersion !== "unlabeled/legacy");
const activeVersionRows = rows.filter((row) => row.strategyVersion.startsWith(`v${activeVersion?.version ?? -1} `));
const bySetup = Object.fromEntries(
  Array.from(new Set(labeledRows.map((row) => row.setupType)))
    .map((setup) => [setup, summarize(labeledRows.filter((row) => row.setupType === setup))])
);
const activeBySetup = Object.fromEntries(
  Array.from(new Set(activeVersionRows.map((row) => row.setupType)))
    .map((setup) => [setup, summarize(activeVersionRows.filter((row) => row.setupType === setup))])
);

const tokens = Object.values(rows.reduce<Record<string, Row[]>>((acc, row) => {
  (acc[row.tokenAddress] ??= []).push(row);
  return acc;
}, {}))
  .map((tokenRows) => ({
    symbol: tokenRows[0].symbol,
    tokenAddress: tokenRows[0].tokenAddress,
    trades: tokenRows.length,
    pnlUsd: tokenRows.reduce((sum, row) => sum + row.pnlUsd, 0),
    averageReturnPct: tokenRows.reduce((sum, row) => sum + row.returnPct, 0) / tokenRows.length
  }))
  .filter((token) => token.trades >= 2)
  .sort((a, b) => a.pnlUsd - b.pnlUsd);

console.log(JSON.stringify({
  generatedAt: new Date(),
  activeVersion: activeVersion ? {
    version: activeVersion.version,
    name: activeVersion.name,
    activatedAt: activeVersion.activatedAt,
    createdAt: activeVersion.createdAt
  } : null,
  dataCoverage: {
    closedPositions: positions.length,
    labeledOutcomes: outcomes.length,
    outcomeCoveragePct: positions.length ? outcomes.length / positions.length * 100 : 0
  },
  allTrades: summarize(rows),
  labeledOutcomesOnly: summarize(labeledRows),
  byRecordedStrategyVersion: byVersion,
  bySetupLabeledOutcomes: bySetup,
  activeVersionBySetup: activeBySetup,
  chronologicalCohorts: {
    beforeActiveVersion: summarize(beforeActive),
    sinceActiveVersion: summarize(sinceActive),
    previousBeforeRecent25: summarize(previous),
    recent25: summarize(recent25)
  },
  repeatedTokensWorst: tokens.slice(0, 10),
  repeatedTokensBest: tokens.slice(-10).reverse()
}, null, 2));

await prisma.$disconnect();
