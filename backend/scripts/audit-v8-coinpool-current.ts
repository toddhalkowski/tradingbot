import { prisma } from "../src/db/client.js";

const [pool,poolMembers,pump,decisions,trades,rejections,workers] = await Promise.all([
  prisma.$queryRaw<Array<Record<string,unknown>>>`
    SELECT count(*) FILTER(WHERE state IN ('WARMING_UP','ACTIVE_QUALIFIED','TRADE_PROTECTED'))::int live,
      count(*) FILTER(WHERE primary_lane='V8_LOW_CAP_WARMUP' AND state IN ('WARMING_UP','ACTIVE_QUALIFIED','TRADE_PROTECTED'))::int "v8Lane",
      count(*) FILTER(WHERE primary_lane='V8_LOW_CAP_WARMUP' AND state='ACTIVE_QUALIFIED')::int "v8ActiveQualified",
      count(*) FILTER(WHERE primary_lane='V8_LOW_CAP_WARMUP' AND state='WARMING_UP')::int "v8Warming",
      count(*) FILTER(WHERE state='DEPRIORITIZED')::int deprioritized,
      count(*) FILTER(WHERE state='ARCHIVED')::int archived
    FROM candidate_pool_memberships`,
  prisma.$queryRaw<Array<Record<string,unknown>>>`
    WITH latest AS (SELECT DISTINCT ON (token.id) token.symbol,token.token_address,membership.state,membership.source,
      pair.market_cap,pair.fdv,pair.liquidity_usd,pair.volume_5m,pair.buys_5m,pair.sells_5m,pair.pair_created_at,
      (SELECT count(*) FROM candidate_market_snapshots snapshot WHERE lower(snapshot.token_address)=lower(token.token_address)) snapshots
      FROM candidate_pool_memberships membership JOIN tokens token ON token.token_address=membership.token_address
      JOIN dex_pairs pair ON pair.token_id=token.id
      WHERE membership.primary_lane='V8_LOW_CAP_WARMUP' AND membership.state IN ('WARMING_UP','ACTIVE_QUALIFIED','TRADE_PROTECTED')
      ORDER BY token.id,pair.updated_at DESC)
    SELECT symbol,token_address "tokenAddress",state,source,COALESCE(market_cap,fdv,0)::float8 "marketCap",
      liquidity_usd::float8 liquidity,volume_5m::float8 "volume5m",(buys_5m+sells_5m)::int "txns5m",snapshots,
      round((liquidity_usd/NULLIF(COALESCE(market_cap,fdv),0)*100)::numeric,1)::float8 "liquidityPct",
      EXTRACT(epoch FROM(now()-pair_created_at))/60 "ageMinutes"
    FROM latest ORDER BY state,market_cap DESC`,
  prisma.$queryRaw<Array<Record<string,unknown>>>`
    SELECT event_type "eventType",count(*)::int persisted,
      count(*) FILTER(WHERE dex_matched_at IS NOT NULL)::int "dexMatched",
      count(*) FILTER(WHERE approaching_band_at IS NOT NULL)::int approaching,
      count(*) FILTER(WHERE entered_v8_band_at IS NOT NULL)::int "enteredBand",
      count(*) FILTER(WHERE four_snapshot_ready_at IS NOT NULL)::int "fourSnapshots",
      count(*) FILTER(WHERE v8_approved_at IS NOT NULL)::int approved,
      count(*) FILTER(WHERE traded_at IS NOT NULL)::int traded,
      count(*) FILTER(WHERE closed_profitable_at IS NOT NULL)::int profitable
    FROM pumpportal_discovery_events GROUP BY event_type ORDER BY event_type`,
  prisma.$queryRaw<Array<Record<string,unknown>>>`
    SELECT count(*)::int evaluated,count(*) FILTER(WHERE decision_status='WOULD_BUY')::int accepted,
      count(*) FILTER(WHERE execution_status IN ('EXECUTED','FILLED'))::int filled,
      count(*) FILTER(WHERE execution_status='FAILED')::int failed,
      count(DISTINCT token_address)::int "uniqueTokens",max(created_at) "lastEvaluatedAt"
    FROM v8_paper_decisions WHERE decision_schema_version='v8-early-meme-40k-100k-v4'`,
  prisma.$queryRaw<Array<Record<string,unknown>>>`
    SELECT count(*)::int completed,count(*) FILTER(WHERE realized_pnl_usd>0)::int wins,
      count(*) FILTER(WHERE realized_pnl_usd<=0)::int losses,sum(realized_pnl_usd)::float8 "netPnl",
      avg(realized_pnl_usd)::float8 expectancy,avg(realized_return_pct)::float8 "avgReturnPct",
      percentile_cont(.5) WITHIN GROUP(ORDER BY realized_return_pct)::float8 "medianReturnPct",
      min(realized_return_pct)::float8 worst,max(realized_return_pct)::float8 best,
      count(*) FILTER(WHERE realized_return_pct<=-30)::int "severeLosses",
      count(*) FILTER(WHERE exit_reason='LIQUIDITY_COLLAPSE')::int "liquidityCollapses",
      avg(max_gain_percent)::float8 "avgMaxGainPct",avg(max_drawdown_percent)::float8 "avgMaxDrawdownPct"
    FROM paper_positions WHERE strategy_lane='V8' AND opened_at>='2026-08-11T17:27:38.376Z' AND status NOT IN ('OPEN','PARTIALLY_CLOSED')`,
  prisma.$queryRaw<Array<Record<string,unknown>>>`
    SELECT reason,count(*)::int count FROM (SELECT jsonb_array_elements_text(COALESCE(evaluation_json#>'{evaluation,failed}','[]'::jsonb)) reason
      FROM v8_paper_decisions WHERE decision_schema_version='v8-early-meme-40k-100k-v4' AND created_at>=now()-interval '24 hours') failures
    GROUP BY reason ORDER BY count DESC LIMIT 15`,
  prisma.$queryRaw<Array<Record<string,unknown>>>`
    SELECT worker_name "workerName",status,last_heartbeat_at "lastHeartbeatAt",consecutive_failures "failures",details_json details
    FROM worker_heartbeats WHERE worker_name IN ('pumpportal-discovery','token-discovery','buy-strategy','paper-buy','paper-position-monitor','notification-outbox','pair-snapshot')
    ORDER BY worker_name`
]);
console.log(JSON.stringify({at:new Date(),pool:pool[0],poolMembers,pump,decisions:decisions[0],trades:trades[0],rejections,workers},
  (_key,value)=>typeof value==="bigint"?Number(value):value,2));
await prisma.$disconnect();
