import { prisma } from "../src/db/client.js";
import { candidatePoolService } from "../src/services/candidatePoolService.js";

const releaseRows = await prisma.$queryRaw<Array<{
  release: string; schema: string; configId: string; createdAt: Date;
  decisionStatus: string; executionStatus: string | null; positionId: string | null;
  evaluationJson: Record<string, unknown>; decisionCreatedAt: Date;
  positionStatus: string | null; tokenSymbol: string | null; initialSizeUsd: unknown;
  pnlUsd: unknown; returnPct: unknown; maxGainPct: unknown; maxDrawdownPct: unknown;
  exitReason: string | null; openedAt: Date | null; closedAt: Date | null;
}>>`
  SELECT coalesce(c.config_json->>'releaseKey','UNKNOWN') release,
    coalesce(c.config_json->>'decisionSchemaVersion','UNKNOWN') schema,
    c.id AS "configId", c.created_at AS "createdAt",
    d.decision_status AS "decisionStatus", d.execution_status AS "executionStatus",
    d.paper_position_id AS "positionId", d.evaluation_json AS "evaluationJson",
    d.created_at AS "decisionCreatedAt", p.status AS "positionStatus", p.token_symbol AS "tokenSymbol",
    p.initial_position_size_usd AS "initialSizeUsd", p.realized_pnl_usd AS "pnlUsd",
    p.realized_return_pct AS "returnPct", p.max_gain_percent AS "maxGainPct",
    p.max_drawdown_percent AS "maxDrawdownPct", p.exit_reason AS "exitReason",
    p.opened_at AS "openedAt", p.closed_at AS "closedAt"
  FROM v5_paper_decisions d
  JOIN strategy_config_versions c ON c.id=d.strategy_config_version_id
  LEFT JOIN paper_positions p ON p.id=d.paper_position_id
  ORDER BY d.created_at
`;

const [account, positions, execution, exits, notifications] = await Promise.all([
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT starting_balance_usd::float8 AS "startingBalanceUsd", cash_balance_usd::float8 AS "cashUsd",
      open_position_value_usd::float8 AS "openValueUsd", realized_pnl_usd::float8 AS "realizedPnlUsd",
      unrealized_pnl_usd::float8 AS "unrealizedPnlUsd", total_equity_usd::float8 AS "equityUsd",
      max_position_size_usd::float8 AS "maxPositionUsd", max_total_exposure_usd::float8 AS "maxExposureUsd",
      is_active AS "isActive", updated_at AS "updatedAt"
    FROM paper_accounts WHERE name='V5 Independent Paper Account'
  `,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT id, token_symbol AS "tokenSymbol", status, initial_position_size_usd::float8 AS "sizeUsd",
      realized_pnl_usd::float8 AS "pnlUsd", realized_return_pct::float8 AS "returnPct",
      max_gain_percent::float8 AS "maxGainPct", max_drawdown_percent::float8 AS "maxDrawdownPct",
      exit_reason AS "exitReason", tp1_hit AS "tp1Hit", entry_liquidity_usd::float8 AS "entryLiquidityUsd",
      current_liquidity_usd::float8 AS "currentLiquidityUsd", opened_at AS "openedAt", closed_at AS "closedAt"
    FROM paper_positions WHERE strategy_lane='V5' ORDER BY opened_at
  `,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT count(*) FILTER (WHERE f.side='BUY')::int AS "buyFills",
      count(*) FILTER (WHERE f.side='SELL')::int AS "sellFills",
      round(sum(f.fee_usd),4)::float8 AS "feesUsd",
      round(sum(f.network_fee_usd),4)::float8 AS "networkFeesUsd",
      round(sum(f.routing_fee_usd),4)::float8 AS "routingFeesUsd",
      round(avg(f.slippage_bps) FILTER (WHERE f.side='BUY'),2)::float8 AS "avgBuySlippageBps",
      round(avg(f.slippage_bps) FILTER (WHERE f.side='SELL'),2)::float8 AS "avgSellSlippageBps",
      count(*) FILTER (WHERE f.fill_ratio < 1)::int AS "partialFills"
    FROM paper_fills f JOIN paper_positions p ON p.id=f.paper_position_id WHERE p.strategy_lane='V5'
  `,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT coalesce(exit_reason,'OPEN') reason, count(*)::int count,
      round(sum(coalesce(realized_pnl_usd,0)),2)::float8 AS "pnlUsd"
    FROM paper_positions WHERE strategy_lane='V5' GROUP BY 1 ORDER BY count(*) DESC
  `,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT count(*)::int total,
      count(*) FILTER (WHERE n.status='DELIVERED')::int delivered,
      count(*) FILTER (WHERE n.status='FAILED')::int failed,
      count(*) FILTER (WHERE n.status='PENDING')::int pending,
      max(n.delivered_at) AS "lastDeliveredAt"
    FROM notification_outbox n JOIN paper_positions p ON p.id=n.paper_position_id
    WHERE p.strategy_lane='V5'
  `
]);

const num = (value: unknown) => value === null || value === undefined ? 0 : Number(String(value));
const summarizePositions = (rows: typeof positions) => {
  const closed = rows.filter((row) => !["OPEN", "PARTIALLY_CLOSED"].includes(String(row.status)));
  const returns = closed.map((row) => num(row.returnPct)).sort((a,b) => a-b);
  const pnl = closed.map((row) => num(row.pnlUsd));
  const median = returns.length ? (returns.length % 2 ? returns[(returns.length-1)/2] : (returns[returns.length/2-1]+returns[returns.length/2])/2) : 0;
  return {
    totalPositions: rows.length,
    openPositions: rows.length-closed.length,
    completed: closed.length,
    wins: pnl.filter((value) => value>0).length,
    losses: pnl.filter((value) => value<0).length,
    winRatePercent: closed.length ? pnl.filter((value) => value>0).length/closed.length*100 : 0,
    totalPnlUsd: pnl.reduce((sum,value)=>sum+value,0),
    expectancyUsd: closed.length ? pnl.reduce((sum,value)=>sum+value,0)/closed.length : 0,
    averageReturnPercent: closed.length ? returns.reduce((sum,value)=>sum+value,0)/closed.length : 0,
    medianReturnPercent: median,
    bestReturnPercent: returns.length ? Math.max(...returns) : 0,
    worstReturnPercent: returns.length ? Math.min(...returns) : 0,
    worstDrawdownPercent: closed.length ? Math.min(...closed.map((row)=>num(row.maxDrawdownPct))) : 0,
    averageMaxGainPercent: closed.length ? closed.reduce((sum,row)=>sum+num(row.maxGainPct),0)/closed.length : 0,
    tp1HitCount: closed.filter((row)=>Boolean(row.tp1Hit)).length,
    liquidityCollapseCount: closed.filter((row)=>row.exitReason==='LIQUIDITY_COLLAPSE').length
  };
};

const releases = [...new Set(releaseRows.map((row)=>row.release))].map((release) => {
  const rows = releaseRows.filter((row)=>row.release===release);
  const positionIds = new Set(rows.flatMap((row)=>row.positionId ? [row.positionId] : []));
  const releasePositions = positions.filter((row)=>positionIds.has(String(row.id)));
  const failures = new Map<string,number>();
  for (const row of rows) for (const reason of Array.isArray(row.evaluationJson?.failed) ? row.evaluationJson.failed.map(String) : []) {
    failures.set(reason,(failures.get(reason)??0)+1);
  }
  return {
    release, schema: rows[0]?.schema, startedAt: rows[0]?.createdAt,
    lastEvaluatedAt: rows.at(-1)?.decisionCreatedAt ?? null,
    evaluated: rows.length, wouldBuy: rows.filter((row)=>row.decisionStatus==='WOULD_BUY').length,
    filled: rows.filter((row)=>row.executionStatus==='FILLED').length,
    pending: rows.filter((row)=>row.executionStatus==='PENDING').length,
    executionErrors: rows.filter((row)=>row.executionStatus==='EXECUTION_ERROR').length,
    results: summarizePositions(releasePositions),
    topRejectionReasons: [...failures.entries()].sort((a,b)=>b[1]-a[1]).slice(0,12).map(([reason,count])=>({reason,count}))
  };
});

console.log(JSON.stringify({
  generatedAt: new Date(), account: account[0]??null,
  allV5: summarizePositions(positions), releases,
  execution: execution[0]??null, exits, notifications: notifications[0]??null,
  positions, candidatePool: await candidatePoolService.composition()
}, null, 2));
await prisma.$disconnect();
