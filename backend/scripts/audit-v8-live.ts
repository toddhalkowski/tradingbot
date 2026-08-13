import { prisma } from "../src/db/client.js";
import { candidatePoolService } from "../src/services/candidatePoolService.js";

const safe = async <T>(fn: () => Promise<T>, fallback: T) => fn().catch(() => fallback);
const [configs, decisions, account, positions, fills, notifications, workers, outcomes] = await Promise.all([
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT id,name,status,config_json->>'releaseKey' release,
      config_json->>'decisionSchemaVersion' schema,created_at AS "createdAt"
    FROM strategy_config_versions WHERE name ILIKE 'V8%' OR config_json->>'releaseKey' ILIKE 'v8%'
    ORDER BY created_at
  `,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT decision_schema_version schema,count(*)::int evaluated,
      count(*) FILTER(WHERE decision_status='WOULD_BUY')::int accepted,
      count(*) FILTER(WHERE execution_status IN ('EXECUTED','FILLED'))::int filled,
      count(*) FILTER(WHERE execution_status='FAILED')::int failed,
      min(created_at) AS "firstAt",max(created_at) AS "lastAt"
    FROM v8_paper_decisions GROUP BY 1 ORDER BY "firstAt"
  `,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT id,starting_balance_usd::float8 "startingBalanceUsd",cash_balance_usd::float8 "cashUsd",
      open_position_value_usd::float8 "openValueUsd",realized_pnl_usd::float8 "realizedPnlUsd",
      unrealized_pnl_usd::float8 "unrealizedPnlUsd",total_equity_usd::float8 "equityUsd",
      max_open_positions "maxOpenPositions",max_position_size_usd::float8 "maxPositionUsd",
      max_total_exposure_usd::float8 "maxExposureUsd",updated_at "updatedAt"
    FROM paper_accounts WHERE name='V8 Low-Cap Paper Account'
  `,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT id,token_symbol "tokenSymbol",status,initial_position_size_usd::float8 "sizeUsd",
      realized_pnl_usd::float8 "pnlUsd",realized_return_pct::float8 "returnPct",
      max_gain_percent::float8 "maxGainPct",max_drawdown_percent::float8 "maxDrawdownPct",
      exit_reason "exitReason",opened_at "openedAt",closed_at "closedAt"
    FROM paper_positions WHERE strategy_lane='V8' ORDER BY opened_at
  `,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT count(*) FILTER(WHERE f.side='BUY')::int "buyFills",
      count(*) FILTER(WHERE f.side='SELL')::int "sellFills",
      round(sum(f.fee_usd),4)::float8 "feesUsd",round(avg(f.slippage_bps),2)::float8 "avgSlippageBps",
      count(*) FILTER(WHERE f.fill_ratio<1)::int "partialFills"
    FROM paper_fills f JOIN paper_positions p ON p.id=f.paper_position_id WHERE p.strategy_lane='V8'
  `,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT count(*)::int total,count(*) FILTER(WHERE n.status='DELIVERED')::int delivered,
      count(*) FILTER(WHERE n.status='FAILED')::int failed,count(*) FILTER(WHERE n.status='PENDING')::int pending,
      max(n.delivered_at) "lastDeliveredAt"
    FROM notification_outbox n JOIN paper_positions p ON p.id=n.paper_position_id WHERE p.strategy_lane='V8'
  `,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT worker_name "workerName",status,last_heartbeat_at "lastHeartbeatAt",
      consecutive_failures "consecutiveFailures",details_json "details"
    FROM worker_heartbeats ORDER BY worker_name
  `,
  safe(() => prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT count(*)::int total,count(*) FILTER(WHERE eligible_for_learning=true)::int eligible,
      max(created_at) "lastAt" FROM v8_opportunity_outcomes
  `, [])
]);

const reasons = await prisma.$queryRaw<Array<{ reason: string; count: number }>>`
  SELECT reason,count(*)::int count FROM (
    SELECT jsonb_array_elements_text(COALESCE(evaluation_json#>'{evaluation,failed}',evaluation_json->'failed','[]'::jsonb)) reason
    FROM v8_paper_decisions WHERE created_at>=now()-interval '24 hours'
  ) x GROUP BY reason ORDER BY count DESC LIMIT 20
`;
const recent = await prisma.$queryRaw<Array<Record<string, unknown>>>`
  SELECT decision_status "decisionStatus",execution_status "executionStatus",token_address "tokenAddress",
    decision_schema_version schema,evaluation_json#>>'{evaluation,launchStage}' "launchStage",
    evaluation_json#>'{evaluation,failed}' "failed",
    evaluation_json#>'{evaluation,pendingReasons}' "pendingReasons",
    (evaluation_json#>>'{evaluation,v8Band,marketCapUsd}')::float8 "marketCapUsd",
    (evaluation_json#>>'{evaluation,v8Band,liquidityUsd}')::float8 "liquidityUsd",
    (evaluation_json#>>'{evaluation,v8Band,liquidityToMarketCapRatio}')::float8 "liquidityRatio",
    evaluation_json#>'{evaluation,participantEvidence}' "participantEvidence",
    created_at "createdAt" FROM v8_paper_decisions ORDER BY created_at DESC LIMIT 20
`;
const migrations = await prisma.$queryRaw<Array<Record<string, unknown>>>`
  SELECT migration_name "migrationName",finished_at "finishedAt",rolled_back_at "rolledBackAt"
  FROM _prisma_migrations WHERE migration_name LIKE '%v8%' ORDER BY started_at
`;
const laneConstraint = await prisma.$queryRaw<Array<Record<string, unknown>>>`
  SELECT pg_get_constraintdef(oid) definition FROM pg_constraint
  WHERE conname='candidate_pool_memberships_lane_check'
`;
const v8Supply = await prisma.$queryRaw<Array<Record<string, unknown>>>`
  WITH latest AS (
    SELECT DISTINCT ON (t.token_address) t.token_address,m.state,m.primary_lane,p.*,
      (SELECT count(*) FROM candidate_market_snapshots s WHERE lower(s.token_address)=lower(t.token_address)) snapshots
    FROM candidate_pool_memberships m JOIN tokens t ON t.token_address=m.token_address
    JOIN dex_pairs p ON p.token_id=t.id
    WHERE m.state IN ('WARMING_UP','ACTIVE_QUALIFIED','TRADE_PROTECTED')
    ORDER BY t.token_address,p.updated_at DESC
  ) SELECT count(*)::int active,
    count(*) FILTER(WHERE COALESCE(market_cap,fdv,0) BETWEEN 40000 AND 100000)::int "marketCapBand",
    count(*) FILTER(WHERE COALESCE(market_cap,fdv,0) BETWEEN 40000 AND 100000
      AND liquidity_usd>=COALESCE(market_cap,fdv,0)*0.10)::int "ratioQualified",
    count(*) FILTER(WHERE COALESCE(market_cap,fdv,0) BETWEEN 40000 AND 100000
      AND liquidity_usd>=COALESCE(market_cap,fdv,0)*0.10 AND snapshots>=4)::int "fourSnapshotReady",
    count(*) FILTER(WHERE COALESCE(market_cap,fdv,0) BETWEEN 40000 AND 100000
      AND liquidity_usd>=COALESCE(market_cap,fdv,0)*0.10 AND snapshots>=4
      AND pair_created_at BETWEEN now()-interval '12 hours' AND now()-interval '15 minutes')::int "ageReady",
    count(*) FILTER(WHERE COALESCE(market_cap,fdv,0) BETWEEN 40000 AND 100000
      AND liquidity_usd>=COALESCE(market_cap,fdv,0)*0.10 AND snapshots>=4
      AND pair_created_at BETWEEN now()-interval '3 hours' AND now()-interval '15 minutes')::int "preferredAgeReady"
  FROM latest
`;

console.log(JSON.stringify({generatedAt:new Date(),configs,migrations,laneConstraint:laneConstraint[0]??null,decisions,account:account[0]??null,
  positions,fills:fills[0]??null,notifications:notifications[0]??null,outcomes:outcomes[0]??null,
  candidatePool:await candidatePoolService.composition(),v8Supply:v8Supply[0]??null,topRejections24h:reasons,recent,
  workers:workers.filter((row)=>/buy|discover|snapshot|paper|notification/i.test(String(row.workerName)))},null,2));
await prisma.$disconnect();
