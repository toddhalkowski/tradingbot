import { prisma } from "../src/db/client.js";

type Row = {
  positionId: string; tokenAddress: string; openedAt: Date; closedAt: Date | null;
  finalReturn: number | { toString(): string }; maxGain: number | { toString(): string };
  maxDrawdown: number | { toString(): string }; exitReason: string | null;
  observedAt: Date | null; priceUsd: number | { toString(): string } | null;
  liquidityUsd: number | { toString(): string } | null; volume5m: number | { toString(): string } | null;
  buys5m: number | null; sells5m: number | null; marketCapUsd: number | { toString(): string } | null;
  actualUniqueBuyers5m: number | null; participantTrusted: boolean | null;
};

const n = (value: unknown) => value === null || value === undefined ? null : Number(String(value));
const pct = (start: number | null, end: number | null) => start && end !== null ? (end - start) / start * 100 : null;
const avg = (values: Array<number | null>) => {
  const usable = values.filter((value): value is number => value !== null && Number.isFinite(value));
  return usable.length ? usable.reduce((sum, value) => sum + value, 0) / usable.length : null;
};
const median = (values: Array<number | null>) => {
  const usable = values.filter((value): value is number => value !== null && Number.isFinite(value)).sort((a, b) => a - b);
  if (!usable.length) return null;
  const middle = Math.floor(usable.length / 2);
  return usable.length % 2 ? usable[middle] : (usable[middle - 1] + usable[middle]) / 2;
};
const round = (value: number | null) => value === null ? null : Math.round(value * 100) / 100;

const rows = await prisma.$queryRaw<Row[]>`
  SELECT outcome.paper_position_id AS "positionId", outcome.token_address AS "tokenAddress",
    position.opened_at AS "openedAt", position.closed_at AS "closedAt",
    outcome.final_return_percent AS "finalReturn", outcome.max_gain_percent AS "maxGain",
    outcome.max_drawdown_percent AS "maxDrawdown", outcome.exit_reason AS "exitReason",
    snapshot.observed_at AS "observedAt", snapshot.price_usd AS "priceUsd",
    snapshot.liquidity_usd AS "liquidityUsd", snapshot.volume_5m AS "volume5m",
    snapshot.buys_5m AS "buys5m", snapshot.sells_5m AS "sells5m",
    snapshot.market_cap_usd AS "marketCapUsd",
    CASE WHEN snapshot.snapshot_json ->> 'participantConfidence' IN ('MEDIUM', 'HIGH')
      AND COALESCE((snapshot.snapshot_json ->> 'participantCoveragePercent5m')::float, 0) >= 50
      AND COALESCE((snapshot.snapshot_json ->> 'participantPaginationTruncated')::boolean, false) = false
      THEN (snapshot.snapshot_json ->> 'actualUniqueBuyers5m')::int END AS "actualUniqueBuyers5m",
    CASE WHEN snapshot.snapshot_json ->> 'participantConfidence' IN ('MEDIUM', 'HIGH')
      AND COALESCE((snapshot.snapshot_json ->> 'participantCoveragePercent5m')::float, 0) >= 50
      AND COALESCE((snapshot.snapshot_json ->> 'participantPaginationTruncated')::boolean, false) = false
      THEN true ELSE false END AS "participantTrusted"
  FROM trade_outcomes outcome
  JOIN paper_positions position ON position.id = outcome.paper_position_id
  JOIN strategy_config_versions strategy ON strategy.id = outcome.strategy_config_version_id
  LEFT JOIN candidate_market_snapshots snapshot
    ON lower(snapshot.token_address) = lower(outcome.token_address)
    AND snapshot.observed_at BETWEEN position.opened_at - interval '30 minutes'
      AND position.opened_at + interval '10 minutes'
  WHERE strategy.status = 'ACTIVE'
  ORDER BY outcome.paper_position_id, snapshot.observed_at ASC
`;

const byPosition = new Map<string, Row[]>();
for (const row of rows) byPosition.set(row.positionId, [...(byPosition.get(row.positionId) ?? []), row]);

type Trade = {
  cohort: string; finalReturn: number; maxGain: number; maxDrawdown: number; exitReason: string | null;
  preSnapshots: number; prePriceChange: number | null; distanceFromPreHigh: number | null;
  preVolumeChange: number | null; preLiquidityChange: number | null; prePressureChange: number | null;
  pressureAtEntry: number | null; preBuyerBreadthChange: number | null; trustedBuyerCoverage: boolean;
  return1m: number | null; return3m: number | null; return5m: number | null;
  marketCapAtEntry: number | null; liquidityAtEntry: number | null; volumeAtEntry: number | null;
};

function cohort(row: Row) {
  const finalReturn = n(row.finalReturn)!;
  const maxGain = n(row.maxGain)!;
  if ((row.exitReason ?? "").includes("LIQUIDITY_COLLAPSE")) return "LIQUIDITY_COLLAPSE";
  if (maxGain >= 20 && finalReturn < 0) return "PROFIT_SURRENDER";
  if (finalReturn <= -25) return "SEVERE_LOSS";
  if (finalReturn > 0) return "PROFITABLE";
  return "ORDINARY_LOSS";
}

const trades: Trade[] = [];
for (const positionRows of byPosition.values()) {
  const base = positionRows[0];
  const entryMs = base.openedAt.getTime();
  const points = positionRows.filter((row) => row.observedAt && n(row.priceUsd)! > 0);
  const pre = points.filter((row) => row.observedAt!.getTime() <= entryMs);
  const post = points.filter((row) => row.observedAt!.getTime() >= entryMs);
  const first = pre[0] ?? null;
  const last = pre.at(-1) ?? null;
  const priceAtEntry = n(last?.priceUsd);
  const pressure = (row: Row | null) => {
    if (!row) return null;
    const total = (row.buys5m ?? 0) + (row.sells5m ?? 0);
    return total ? (row.buys5m ?? 0) / total : null;
  };
  const closestReturn = (minutes: number) => {
    if (!priceAtEntry || !post.length) return null;
    const target = entryMs + minutes * 60_000;
    const closest = [...post].sort((a, b) => Math.abs(a.observedAt!.getTime() - target) - Math.abs(b.observedAt!.getTime() - target))[0];
    return Math.abs(closest.observedAt!.getTime() - target) <= 2 * 60_000 ? pct(priceAtEntry, n(closest.priceUsd)) : null;
  };
  const preHigh = pre.length ? Math.max(...pre.map((row) => n(row.priceUsd)!)) : null;
  const trusted = pre.filter((row) => row.participantTrusted && row.actualUniqueBuyers5m !== null);
  trades.push({
    cohort: cohort(base), finalReturn: n(base.finalReturn)!, maxGain: n(base.maxGain)!,
    maxDrawdown: n(base.maxDrawdown)!, exitReason: base.exitReason,
    preSnapshots: pre.length,
    prePriceChange: pct(n(first?.priceUsd), priceAtEntry),
    distanceFromPreHigh: preHigh && priceAtEntry ? (priceAtEntry - preHigh) / preHigh * 100 : null,
    preVolumeChange: pct(n(first?.volume5m), n(last?.volume5m)),
    preLiquidityChange: pct(n(first?.liquidityUsd), n(last?.liquidityUsd)),
    prePressureChange: pressure(first) !== null && pressure(last) !== null ? (pressure(last)! - pressure(first)!) * 100 : null,
    pressureAtEntry: pressure(last),
    preBuyerBreadthChange: trusted.length >= 2 ? pct(trusted[0].actualUniqueBuyers5m, trusted.at(-1)!.actualUniqueBuyers5m) : null,
    trustedBuyerCoverage: trusted.length >= 2,
    return1m: closestReturn(1), return3m: closestReturn(3), return5m: closestReturn(5),
    marketCapAtEntry: n(last?.marketCapUsd), liquidityAtEntry: n(last?.liquidityUsd), volumeAtEntry: n(last?.volume5m)
  });
}

const metrics: Array<keyof Trade> = [
  "finalReturn", "maxGain", "maxDrawdown", "preSnapshots", "prePriceChange", "distanceFromPreHigh",
  "preVolumeChange", "preLiquidityChange", "prePressureChange", "pressureAtEntry", "preBuyerBreadthChange",
  "return1m", "return3m", "return5m", "marketCapAtEntry", "liquidityAtEntry", "volumeAtEntry"
];
const cohorts = Array.from(new Set(trades.map((trade) => trade.cohort)));
const summary = Object.fromEntries(cohorts.map((name) => {
  const subset = trades.filter((trade) => trade.cohort === name);
  return [name, {
    count: subset.length,
    averages: Object.fromEntries(metrics.map((metric) => [metric, round(avg(subset.map((trade) => typeof trade[metric] === "number" ? trade[metric] as number : null)))])),
    medians: Object.fromEntries(metrics.map((metric) => [metric, round(median(subset.map((trade) => typeof trade[metric] === "number" ? trade[metric] as number : null)))])),
    trustedBuyerTrajectoryCount: subset.filter((trade) => trade.trustedBuyerCoverage).length,
    topExitReasons: Object.entries(subset.reduce<Record<string, number>>((acc, trade) => {
      const reason = trade.exitReason ?? "UNKNOWN"; acc[reason] = (acc[reason] ?? 0) + 1; return acc;
    }, {})).sort((a, b) => b[1] - a[1]).slice(0, 6)
  }];
}));

const winners = trades.filter((trade) => trade.cohort === "PROFITABLE");
const losers = trades.filter((trade) => trade.cohort !== "PROFITABLE");
const contrasts = metrics.flatMap((metric) => {
  const winnerAverage = avg(winners.map((trade) => typeof trade[metric] === "number" ? trade[metric] as number : null));
  const loserAverage = avg(losers.map((trade) => typeof trade[metric] === "number" ? trade[metric] as number : null));
  return winnerAverage === null || loserAverage === null ? [] : [{
    metric, winnerAverage: round(winnerAverage), loserAverage: round(loserAverage), difference: round(winnerAverage - loserAverage)
  }];
});

const rule = (name: string, eligible: (trade: Trade) => boolean, passes: (trade: Trade) => boolean) => {
  const measured = trades.filter(eligible);
  const selected = measured.filter(passes);
  const rejected = measured.filter((trade) => !passes(trade));
  const stats = (rows: Trade[]) => ({
    count: rows.length,
    winRate: round(rows.length ? rows.filter((trade) => trade.finalReturn > 0).length / rows.length * 100 : null),
    expectancy: round(avg(rows.map((trade) => trade.finalReturn))),
    severeLossRate: round(rows.length ? rows.filter((trade) => trade.finalReturn <= -25 || trade.cohort === "LIQUIDITY_COLLAPSE").length / rows.length * 100 : null),
    profitSurrenderRate: round(rows.length ? rows.filter((trade) => trade.cohort === "PROFIT_SURRENDER").length / rows.length * 100 : null)
  });
  return { name, measured: measured.length, pass: stats(selected), fail: stats(rejected) };
};

const candidateRules = [
  rule("pre-entry move <= 10%", (trade) => trade.prePriceChange !== null, (trade) => trade.prePriceChange! <= 10),
  rule("entry at least 3% below recent high", (trade) => trade.distanceFromPreHigh !== null, (trade) => trade.distanceFromPreHigh! <= -3),
  rule("5m volume at entry >= $10k", (trade) => trade.volumeAtEntry !== null, (trade) => trade.volumeAtEntry! >= 10_000),
  rule("non-chasing combination", (trade) => trade.prePriceChange !== null && trade.distanceFromPreHigh !== null && trade.volumeAtEntry !== null,
    (trade) => trade.prePriceChange! <= 12 && trade.distanceFromPreHigh! <= -3 && trade.volumeAtEntry! >= 10_000),
  rule("avoid >15% move entered within 2% of high", (trade) => trade.prePriceChange !== null && trade.distanceFromPreHigh !== null,
    (trade) => !(trade.prePriceChange! > 15 && trade.distanceFromPreHigh! > -2)),
  rule("3m continuation >= 5%", (trade) => trade.return3m !== null, (trade) => trade.return3m! >= 5),
  rule("5m continuation >= 5%", (trade) => trade.return5m !== null, (trade) => trade.return5m! >= 5),
  rule("5m continuation >= 10%", (trade) => trade.return5m !== null, (trade) => trade.return5m! >= 10)
];

console.log(JSON.stringify({
  generatedAt: new Date().toISOString(), activeV3Trades: trades.length,
  dataCoverage: {
    fourOrMorePreSnapshots: trades.filter((trade) => trade.preSnapshots >= 4).length,
    earlyReturn5m: trades.filter((trade) => trade.return5m !== null).length,
    trustedBuyerTrajectory: trades.filter((trade) => trade.trustedBuyerCoverage).length
  },
  cohorts: summary,
  winnerVsNonWinner: contrasts,
  candidateRules
}, null, 2));

await prisma.$disconnect();
