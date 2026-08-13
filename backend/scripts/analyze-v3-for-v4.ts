import { prisma } from "../src/db/client.js";

type Row = Record<string, unknown>;
const rows = (value: unknown) => value as Row[];

const active = await prisma.strategyConfigVersion.findFirst({ where: { status: "ACTIVE" } });
if (!active) throw new Error("No active strategy configuration.");

const trades = rows(await prisma.$queryRawUnsafe(`
  SELECT
    p.id,
    p.token_address,
    COALESCE(p.token_symbol, b.token_symbol, 'UNKNOWN') AS symbol,
    p.initial_position_size_usd::float8 AS position_usd,
    p.tp1_hit,
    p.exit_reason,
    p.entry_ts,
    p.closed_at,
    EXTRACT(EPOCH FROM (p.closed_at - p.entry_ts)) / 60.0 AS hold_minutes,
    o.final_return_percent::float8 AS return_pct,
    o.realized_pnl_usd::float8 AS pnl_usd,
    o.max_gain_percent::float8 AS max_gain_pct,
    o.max_drawdown_percent::float8 AS max_drawdown_pct,
    o.was_exit_too_late,
    o.did_liquidity_collapse,
    b.buy_score,
    b.setup_type,
    b.market_cap::float8 AS market_cap,
    b.liquidity_usd::float8 AS liquidity_usd,
    b.volume_5m::float8 AS volume_5m,
    b.volume_1h::float8 AS volume_1h,
    b.buys_5m,
    b.sells_5m,
    b.price_change_5m::float8 AS price_change_5m,
    b.price_change_1h::float8 AS price_change_1h,
    b.pair_age_minutes,
    (SELECT COUNT(*)::int FROM position_market_timeline t WHERE t.paper_position_id = p.id) AS timeline_count,
    (SELECT COUNT(*)::int FROM shadow_exit_trials s WHERE s.paper_position_id = p.id) AS shadow_trial_count,
    (SELECT COUNT(*)::int FROM shadow_exit_trials s WHERE s.paper_position_id = p.id AND s.status = 'COMPLETED') AS completed_shadow_count,
    (SELECT COALESCE(SUM(f.fee_usd + f.network_fee_usd + f.routing_fee_usd), 0)::float8
       FROM paper_fills f WHERE f.paper_position_id = p.id) AS execution_cost_usd
  FROM paper_positions p
  JOIN trade_outcomes o ON o.paper_position_id = p.id
  LEFT JOIN buy_signals b ON b.id = p.buy_signal_id
  WHERE o.strategy_config_version_id = '${active.id}'
  ORDER BY p.entry_ts
`));

const num = (row: Row, key: string) => Number(row[key] ?? 0);
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return 0;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

function summarize(group: Row[]) {
  const returns = group.map((row) => num(row, "return_pct"));
  const pnl = group.reduce((sum, row) => sum + num(row, "pnl_usd"), 0);
  const costs = group.reduce((sum, row) => sum + num(row, "execution_cost_usd"), 0);
  const winners = group.filter((row) => num(row, "return_pct") > 0);
  return {
    trades: group.length,
    wins: winners.length,
    winRatePct: group.length ? winners.length / group.length * 100 : 0,
    averageReturnPct: group.length ? returns.reduce((sum, value) => sum + value, 0) / group.length : 0,
    medianReturnPct: median(returns),
    pnlUsd: pnl,
    executionCostsUsd: costs,
    averageMaxGainPct: group.length ? group.reduce((sum, row) => sum + num(row, "max_gain_pct"), 0) / group.length : 0,
    averageMaxDrawdownPct: group.length ? group.reduce((sum, row) => sum + num(row, "max_drawdown_pct"), 0) / group.length : 0,
    averageHoldMinutes: group.length ? group.reduce((sum, row) => sum + num(row, "hold_minutes"), 0) / group.length : 0,
    tp1RatePct: group.length ? group.filter((row) => row.tp1_hit).length / group.length * 100 : 0,
    exitsTooLate: group.filter((row) => row.was_exit_too_late).length,
    liquidityCollapses: group.filter((row) => row.did_liquidity_collapse).length
  };
}

function groupBy(labeler: (row: Row) => string) {
  const groups = new Map<string, Row[]>();
  for (const row of trades) {
    const label = labeler(row);
    groups.set(label, [...(groups.get(label) ?? []), row]);
  }
  return Object.fromEntries([...groups.entries()].map(([label, group]) => [label, summarize(group)]));
}

const repeated = Object.entries(groupBy((row) => String(row.token_address)))
  .map(([tokenAddress, summary]) => ({
    tokenAddress,
    symbol: trades.find((row) => row.token_address === tokenAddress)?.symbol,
    ...summary
  }))
  .filter((item) => item.trades > 1)
  .sort((a, b) => a.pnlUsd - b.pnlUsd);

const gainSurrender = trades
  .filter((row) => num(row, "max_gain_pct") >= 20)
  .map((row) => ({
    symbol: row.symbol,
    maxGainPct: num(row, "max_gain_pct"),
    finalReturnPct: num(row, "return_pct"),
    exitReason: row.exit_reason,
    holdMinutes: num(row, "hold_minutes")
  }))
  .sort((a, b) => (a.finalReturnPct - a.maxGainPct) - (b.finalReturnPct - b.maxGainPct));

console.log(JSON.stringify({
  activeStrategy: { id: active.id, version: active.version, name: active.name, activatedAt: active.activatedAt },
  overall: summarize(trades),
  byExitReason: groupBy((row) => String(row.exit_reason ?? "UNKNOWN")),
  byBuyScore: groupBy((row) => {
    const score = num(row, "buy_score");
    return score < 65 ? "60-64" : score < 70 ? "65-69" : score < 75 ? "70-74" : "75+";
  }),
  byPositionSize: groupBy((row) => {
    const size = num(row, "position_usd");
    return size <= 7.5 ? "$5-$7.50" : size <= 12.5 ? "$7.51-$12.50" : "$12.51-$20";
  }),
  byLiquidity: groupBy((row) => {
    const value = num(row, "liquidity_usd");
    return value < 20_000 ? "$10k-$20k" : value < 35_000 ? "$20k-$35k" : "$35k+";
  }),
  byMarketCap: groupBy((row) => {
    const value = num(row, "market_cap");
    return value < 150_000 ? "$75k-$150k" : value < 300_000 ? "$150k-$300k" : value < 750_000 ? "$300k-$750k" : "$750k+";
  }),
  byFiveMinuteMove: groupBy((row) => {
    const value = num(row, "price_change_5m");
    return value < 5 ? "<5%" : value < 15 ? "5%-15%" : value < 30 ? "15%-30%" : "30%+";
  }),
  byPairAge: groupBy((row) => {
    const value = num(row, "pair_age_minutes");
    return value < 60 ? "15m-1h" : value < 360 ? "1h-6h" : "6h-24h";
  }),
  repeatedTokensWorst: repeated.slice(0, 8),
  repeatedTokensBest: repeated.slice(-8).reverse(),
  gainSurrenderWorst: gainSurrender.slice(0, 12),
  telemetry: {
    positionsWithFourTimelinePoints: trades.filter((row) => num(row, "timeline_count") >= 4).length,
    averageTimelinePoints: trades.reduce((sum, row) => sum + num(row, "timeline_count"), 0) / Math.max(1, trades.length),
    positionsWithShadowTrials: trades.filter((row) => num(row, "shadow_trial_count") > 0).length,
    positionsWithCompletedShadowTrials: trades.filter((row) => num(row, "completed_shadow_count") > 0).length
  }
}, null, 2));

await prisma.$disconnect();
