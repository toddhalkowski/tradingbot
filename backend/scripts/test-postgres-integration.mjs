import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import process from "node:process";
import pg from "pg";
import dotenv from "dotenv";

dotenv.config({ path: "../.env.local" });
dotenv.config({ path: ".env.local" });
const adminUrl = process.env.TEST_POSTGRES_ADMIN_URL ?? process.env.DATABASE_URL ??
  "postgresql://postgres:postgres@127.0.0.1:5432/postgres";
const databaseName = `tradingbot_test_${crypto.randomBytes(6).toString("hex")}`;
const admin = new pg.Client({ connectionString: adminUrl });
const databaseUrl = new URL(adminUrl);
databaseUrl.pathname = `/${databaseName}`;

try {
  await admin.connect();
  await admin.query(`CREATE DATABASE "${databaseName}"`);
  execFileSync("npx", [
    "-y", "-p", "node@20", "node",
    "node_modules/prisma/build/index.js", "migrate", "deploy"
  ], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: databaseUrl.toString() },
    stdio: "inherit"
  });

  const testDb = new pg.Client({ connectionString: databaseUrl.toString() });
  await testDb.connect();
  try {
    const position = await testDb.query(`
      INSERT INTO paper_positions (
        source_wallet, token_address, pair_address, entry_ts, entry_price_usd,
        average_entry_price_usd, quantity, notional_usd, initial_position_size_usd,
        entry_liquidity_usd
      ) VALUES ('integration', 'token', 'pair', now(), 1, 1, 10, 10, 10, 50000)
      RETURNING id
    `);
    const positionId = position.rows[0].id;
    await testDb.query(`
      INSERT INTO position_market_timeline (
        paper_position_id, token_address, pair_address, observed_at, sequence_number,
        market_snapshot_json, source
      ) VALUES
        ($1, 'token', 'pair', now() - interval '1 minute', 1, '{"priceUsd":1.1}'::jsonb, 'integration'),
        ($1, 'token', 'pair', now(), 2, '{"priceUsd":0.95}'::jsonb, 'integration')
    `, [positionId]);
    await testDb.query(`
      INSERT INTO shadow_exit_trials (
        paper_position_id, strategy_name, status, entry_regime,
        active_net_return_percent, shadow_net_return_percent,
        active_execution_cost_percent, shadow_execution_cost_percent,
        replay_snapshot_count, replay_version
      ) VALUES ($1, 'INTEGRATION', 'COMPLETED', 'BREAKOUT', -2, 3, 1, 1.5, 2, 'test-v1')
    `, [positionId]);
    await testDb.query(`
      INSERT INTO buy_rejection_summaries (
        bucket_start, rejection_reason, setup_type, recommendation,
        evaluation_count, maximum_buy_score, latest_token_address, latest_pair_address
      ) VALUES (date_trunc('hour', now()), 'low volume', 'NONE', 'REJECTED_RISK', 1, 20, 'token', 'pair')
      ON CONFLICT (bucket_start, rejection_reason, setup_type, recommendation) DO UPDATE SET
        evaluation_count = buy_rejection_summaries.evaluation_count + 1
    `);
    await testDb.query(`
      INSERT INTO buy_rejection_summaries (
        bucket_start, rejection_reason, setup_type, recommendation,
        evaluation_count, maximum_buy_score, latest_token_address, latest_pair_address
      ) VALUES (date_trunc('hour', now()), 'low volume', 'NONE', 'REJECTED_RISK', 1, 22, 'token2', 'pair2')
      ON CONFLICT (bucket_start, rejection_reason, setup_type, recommendation) DO UPDATE SET
        evaluation_count = buy_rejection_summaries.evaluation_count + 1,
        maximum_buy_score = GREATEST(buy_rejection_summaries.maximum_buy_score, EXCLUDED.maximum_buy_score)
    `);
    const verified = await testDb.query(`
      SELECT
        (SELECT count(*) FROM position_market_timeline WHERE paper_position_id = $1) AS timeline_count,
        (SELECT decision_context_json IS NULL FROM buy_signals LIMIT 1) AS decision_column_probe,
        (SELECT shadow_net_return_percent FROM shadow_exit_trials WHERE paper_position_id = $1) AS net_return
        ,(SELECT evaluation_count FROM buy_rejection_summaries WHERE rejection_reason = 'low volume') AS rejection_count
        ,(SELECT maximum_buy_score FROM buy_rejection_summaries WHERE rejection_reason = 'low volume') AS rejection_max_score
    `, [positionId]);
    if (Number(verified.rows[0].timeline_count) !== 2 || Number(verified.rows[0].net_return) !== 3 ||
        Number(verified.rows[0].rejection_count) !== 2 || Number(verified.rows[0].rejection_max_score) !== 22) {
      throw new Error("PostgreSQL replay integration assertions failed.");
    }
    console.log("✅ Temporary PostgreSQL migrations, position timeline, regime, and net-return persistence passed");
  } finally {
    await testDb.end();
  }
} finally {
  if (admin.readyForQuery) {
    await admin.query(
      "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()",
      [databaseName]
    ).catch(() => undefined);
    await admin.query(`DROP DATABASE IF EXISTS "${databaseName}"`).catch(() => undefined);
    await admin.end();
  }
}
