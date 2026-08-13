import { prisma } from "../src/db/client.js";

async function rows(sql: string) {
  return prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(sql);
}

const tableExists = await rows(`
  SELECT to_regclass('public.notification_outbox') IS NOT NULL AS "notificationOutbox"
`);
const hasOutbox = Boolean(tableExists[0]?.notificationOutbox);

const report = {
  checkedAt: new Date().toISOString(),
  migration: await rows(`
    SELECT migration_name AS name, finished_at AS "finishedAt", rolled_back_at AS "rolledBackAt"
    FROM _prisma_migrations ORDER BY started_at DESC LIMIT 8
  `),
  notificationOutbox: hasOutbox ? await rows(`
    SELECT status, count(*)::int AS count, min(created_at) AS "oldestAt", max(updated_at) AS "latestAt"
    FROM notification_outbox GROUP BY status ORDER BY status
  `) : [{ status: "TABLE_NOT_DEPLOYED" }],
  workerLease: await rows(`
    SELECT lease_name AS "leaseName", owner_id AS "ownerId", expires_at > now() AS active,
      round(extract(epoch FROM (now() - heartbeat_at)))::int AS "heartbeatAgeSeconds"
    FROM worker_leases WHERE lease_name = 'trading-runtime-primary'
  `),
  workers: await rows(`
    SELECT worker_name AS "workerName", status, consecutive_failures AS "consecutiveFailures",
      round(extract(epoch FROM (now() - last_heartbeat_at)))::int AS "heartbeatAgeSeconds",
      details_json AS details
    FROM worker_heartbeats ORDER BY worker_name
  `),
  paperAccount: await rows(`
    SELECT name, is_active AS "isActive", cash_balance_usd AS "cashBalanceUsd",
      total_equity_usd AS "totalEquityUsd", max_position_size_usd AS "maxPositionSizeUsd",
      max_open_positions AS "maxOpenPositions", max_daily_buys AS "storedMaxDailyBuys"
    FROM paper_accounts WHERE is_active ORDER BY updated_at DESC LIMIT 1
  `),
  positions: await rows(`
    SELECT count(*) FILTER (WHERE status IN ('OPEN','PARTIALLY_CLOSED'))::int AS open,
      max(opened_at) AS "lastOpenedAt", max(closed_at) AS "lastClosedAt"
    FROM paper_positions
  `),
  recentFills: await rows(`
    SELECT side, count(*)::int AS count, max(filled_at) AS latest
    FROM paper_fills WHERE filled_at >= now() - interval '24 hours' GROUP BY side
  `),
  strategies: await rows(`
    SELECT version, name, status, activated_at AS "activatedAt"
    FROM strategy_config_versions ORDER BY version DESC LIMIT 5
  `),
  shadowProgress: await rows(`
    SELECT count(*)::int AS evaluated,
      count(*) FILTER (WHERE shadow_would_buy)::int AS "shadowWouldBuy",
      count(*) FILTER (WHERE shadow_would_buy AND actual_outcome_if_available IS NOT NULL)::int AS completed,
      max(created_at) AS latest
    FROM shadow_strategy_results
    WHERE created_at >= now() - interval '7 days'
  `),
  learning: await rows(`
    SELECT status, analyzed_trade_count AS "analyzedTrades", finished_at AS "finishedAt",
      result_json IS NOT NULL AS "hasResult", strategy_hash IS NOT NULL AS "hasStrategyHash",
      dataset_hash IS NOT NULL AS "hasDatasetHash", feature_schema_version AS "featureSchemaVersion"
    FROM strategy_learning_runs ORDER BY started_at DESC LIMIT 3
  `),
  providers: await rows(`
    SELECT provider, request_count AS requests, external_request_count AS "externalRequests",
      budget_blocked_count AS "budgetBlocks", provider_failure_count AS failures,
      budget_limit AS "budgetLimit", last_success_at AS "lastSuccessAt", last_error AS "lastError"
    FROM provider_usage_daily WHERE usage_date = CURRENT_DATE ORDER BY provider
  `),
  walletFunnel: await rows(`
    SELECT count(*)::int AS total,
      count(*) FILTER (WHERE is_active)::int AS learning,
      count(*) FILTER (WHERE is_active AND ranking_label IN ('ELITE','STRONG','GOOD'))::int AS qualified,
      count(*) FILTER (WHERE last_successful_poll_at >= now() - interval '3 hours')::int AS recentlyPolled
    FROM tracked_wallets
  `),
  xHealth: await rows(`
    SELECT status, post_count AS "postCount", candidate_count AS "candidateCount",
      started_at AS "startedAt", finished_at AS "finishedAt", notes
    FROM x_narrative_scans ORDER BY started_at DESC LIMIT 2
  `),
  candidateFlow: await rows(`
    SELECT count(DISTINCT token_address)::int AS "tokens10m", count(*)::int AS "snapshots10m"
    FROM candidate_market_snapshots WHERE observed_at >= now() - interval '10 minutes'
  `),
  unenrichablePoolEntries: await rows(`
    SELECT t.token_address AS "tokenAddress", t.symbol, t.updated_at AS "updatedAt"
    FROM tokens t
    WHERE NOT EXISTS (
      SELECT 1 FROM dex_pairs p WHERE p.token_id = t.id
    )
    ORDER BY t.updated_at DESC LIMIT 20
  `)
};

console.log(JSON.stringify(report, (_key, value) => typeof value === "bigint" ? Number(value) : value, 2));
await prisma.$disconnect();
