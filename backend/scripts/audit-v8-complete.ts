import { prisma } from "../src/db/client.js";
import { V8_DECISION_SCHEMA_VERSION, V8_PAPER_ACCOUNT_NAME } from "../src/services/learning/v8LowCapChallengerService.js";

const since = "2026-08-12T21:15:28.885Z";
const [account, funnel, execution, performance, recency, rejectionGates, nearMisses, profiles, exits, supply, discovery, pumpPortal, acceptedTrades] = await Promise.all([
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT name,starting_balance_usd::float8 "startingBalance",cash_balance_usd::float8 cash,
      total_equity_usd::float8 equity,realized_pnl_usd::float8 "realizedPnl",
      max_position_size_usd::float8 "maxPosition",max_total_exposure_usd::float8 "maxExposure"
    FROM paper_accounts WHERE name=${V8_PAPER_ACCOUNT_NAME}`,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT count(*)::int evaluated,count(DISTINCT token_address)::int "uniqueTokens",
      count(*) FILTER(WHERE decision_status='WOULD_BUY')::int accepted,
      count(*) FILTER(WHERE execution_status IN ('EXECUTED','FILLED'))::int filled,
      min(created_at) "firstAt",max(created_at) "lastAt",
      max(created_at) FILTER(WHERE decision_status='WOULD_BUY') "lastAcceptedAt"
    FROM v8_paper_decisions WHERE decision_schema_version=${V8_DECISION_SCHEMA_VERSION}`,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT COALESCE(execution_status,'NULL') status,count(*)::int count
    FROM v8_paper_decisions WHERE decision_schema_version=${V8_DECISION_SCHEMA_VERSION}
      AND decision_status='WOULD_BUY' GROUP BY 1 ORDER BY 2 DESC`,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT count(*)::int completed,
      count(*) FILTER(WHERE p.realized_pnl_usd>0)::int wins,
      round(sum(p.realized_pnl_usd),4)::float8 "netPnl",
      round(avg(p.realized_return_pct),4)::float8 "avgReturnPct",
      percentile_cont(.5) WITHIN GROUP(ORDER BY p.realized_return_pct)::float8 "medianReturnPct",
      min(p.realized_return_pct)::float8 "worstReturnPct",max(p.realized_return_pct)::float8 "bestReturnPct",
      count(*) FILTER(WHERE p.exit_reason='LIQUIDITY_COLLAPSE')::int collapses
    FROM paper_positions p JOIN v8_paper_decisions d ON d.paper_position_id=p.id
    WHERE d.decision_schema_version=${V8_DECISION_SCHEMA_VERSION}
      AND p.status NOT IN ('OPEN','PARTIALLY_CLOSED')`,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT max(p.opened_at) "lastTradeAt",max(p.closed_at) "lastClosedAt",
      count(*) FILTER(WHERE p.opened_at>=now()-interval '24 hours')::int "trades24h",
      count(*) FILTER(WHERE p.opened_at>=now()-interval '72 hours')::int "trades72h",
      count(*) FILTER(WHERE p.status IN ('OPEN','PARTIALLY_CLOSED'))::int open
    FROM paper_positions p JOIN v8_paper_decisions d ON d.paper_position_id=p.id
    WHERE d.decision_schema_version=${V8_DECISION_SCHEMA_VERSION}`,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT reason,count(*)::int count FROM (
      SELECT jsonb_array_elements_text(COALESCE(evaluation_json#>'{evaluation,failed}','[]'::jsonb)) reason
      FROM v8_paper_decisions WHERE decision_schema_version=${V8_DECISION_SCHEMA_VERSION}
        AND created_at>=now()-interval '24 hours') r GROUP BY 1 ORDER BY 2 DESC LIMIT 20`,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT array_length(ARRAY(SELECT jsonb_array_elements_text(COALESCE(evaluation_json#>'{evaluation,failed}','[]'::jsonb))),1)::int failures,
      count(*)::int count
    FROM v8_paper_decisions WHERE decision_schema_version=${V8_DECISION_SCHEMA_VERSION}
      AND created_at>=now()-interval '24 hours' GROUP BY 1 ORDER BY 1`,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT COALESCE(evaluation_json#>>'{evaluation,selectedProfile}','NONE') profile,
      count(*)::int evaluated,count(*) FILTER(WHERE decision_status='WOULD_BUY')::int accepted
    FROM v8_paper_decisions WHERE decision_schema_version=${V8_DECISION_SCHEMA_VERSION} GROUP BY 1 ORDER BY 2 DESC`,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT p.exit_reason reason,count(*)::int trades,round(sum(p.realized_pnl_usd),4)::float8 pnl,
      round(avg(p.realized_return_pct),3)::float8 "avgReturnPct"
    FROM paper_positions p JOIN v8_paper_decisions d ON d.paper_position_id=p.id
    WHERE d.decision_schema_version=${V8_DECISION_SCHEMA_VERSION}
      AND p.status NOT IN ('OPEN','PARTIALLY_CLOSED') GROUP BY 1 ORDER BY 2 DESC`,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    WITH latest AS (SELECT DISTINCT ON(t.token_address) t.token_address,m.state,m.primary_lane,p.*,
      (SELECT count(*) FROM candidate_market_snapshots s WHERE lower(s.token_address)=lower(t.token_address)) snapshots
      FROM candidate_pool_memberships m JOIN tokens t ON lower(t.token_address)=lower(m.token_address)
      JOIN dex_pairs p ON p.token_id=t.id WHERE m.state IN ('WARMING_UP','ACTIVE_QUALIFIED','TRADE_PROTECTED')
      ORDER BY t.token_address,p.updated_at DESC)
    SELECT count(*)::int live,count(*) FILTER(WHERE primary_lane='V8_LOW_CAP_WARMUP')::int "v8Lane",
      count(*) FILTER(WHERE COALESCE(market_cap,fdv,0) BETWEEN 40000 AND 100000)::int "inBand",
      count(*) FILTER(WHERE COALESCE(market_cap,fdv,0) BETWEEN 40000 AND 100000 AND liquidity_usd>=COALESCE(market_cap,fdv,0)*.10)::int "liquidityReady",
      count(*) FILTER(WHERE COALESCE(market_cap,fdv,0) BETWEEN 40000 AND 100000 AND liquidity_usd>=COALESCE(market_cap,fdv,0)*.10 AND snapshots>=4)::int "fourSnapshotReady"
    FROM latest`,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT created_at "createdAt",discovered,selected_for_enrichment selected,enriched,activity_passed "activityPassed",
      stored,genuinely_new "genuinelyNew",lane_counts_json "lanes"
    FROM candidate_discovery_funnel_runs ORDER BY created_at DESC LIMIT 5`,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT event_type "eventType",count(*)::int received,count(*) FILTER(WHERE dex_matched_at IS NOT NULL)::int "dexMatched",
      count(*) FILTER(WHERE entered_v8_band_at IS NOT NULL)::int "enteredBand",
      count(*) FILTER(WHERE four_snapshot_ready_at IS NOT NULL)::int "fourSnapshots",
      count(*) FILTER(WHERE v8_approved_at IS NOT NULL)::int approved
    FROM pumpportal_discovery_events WHERE last_seen_at>=now()-interval '24 hours' GROUP BY 1`,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT p.token_symbol symbol,p.opened_at "openedAt",p.realized_pnl_usd::float8 pnl,
      p.realized_return_pct::float8 "returnPct",p.max_gain_percent::float8 "maxGainPct",
      p.max_drawdown_percent::float8 "maxDrawdownPct",p.exit_reason "exitReason",
      d.evaluation_json#>>'{evaluation,entryProfile}' "entryProfile",
      d.evaluation_json#>>'{evaluation,launchStage}' "launchStage",
      (d.evaluation_json#>>'{evaluation,v8Band,marketCapUsd}')::float8 "marketCap",
      (d.evaluation_json#>>'{evaluation,v8Band,liquidityUsd}')::float8 liquidity,
      (d.evaluation_json#>>'{evaluation,activity,volumeToLiquidity}')::float8 "volumeToLiquidity",
      (d.evaluation_json#>>'{evaluation,activity,buyPressure}')::float8 "buyPressure",
      (d.evaluation_json#>>'{evaluation,activity,recentLiquidityChangePercent}')::float8 "liquidityChange",
      (d.evaluation_json#>>'{evaluation,activity,recentVolumeRetentionRatio}')::float8 "volumeRetention",
      (d.evaluation_json#>>'{evaluation,activity,priceAcceleration}')::float8 "priceAcceleration"
    FROM v8_paper_decisions d LEFT JOIN paper_positions p ON p.id=d.paper_position_id
    WHERE d.decision_schema_version=${V8_DECISION_SCHEMA_VERSION} AND d.decision_status='WOULD_BUY'
    ORDER BY d.created_at`
]);

console.log(JSON.stringify({generatedAt:new Date().toISOString(),schema:V8_DECISION_SCHEMA_VERSION,since,
  account:account[0]??null,funnel:funnel[0],execution,performance:performance[0],recency:recency[0],
  rejectionGates,nearMisses,profiles,exits,supply:supply[0],discovery,pumpPortal,acceptedTrades},null,2));
await prisma.$disconnect();
