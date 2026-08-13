import { prisma } from "../src/db/client.js";

async function query(sql: string) {
  return prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(sql);
}

const result = {
  wallets: await query(`
    SELECT count(*)::int total,
      count(*) FILTER (WHERE is_active)::int active,
      count(*) FILTER (
        WHERE is_active AND ranking_label IN ('ELITE','STRONG','GOOD')
      )::int qualified,
      count(*) FILTER (WHERE active_subscription)::int subscribed
    FROM tracked_wallets
  `),
  recentSignals: await query(`
    SELECT recommendation, setup_type, count(*)::int
    FROM buy_signals
    WHERE created_at >= now() - interval '6 hours'
    GROUP BY 1,2 ORDER BY 3 DESC
  `),
  rejectionReasons: await query(`
    SELECT rejection_reason, count(*)::int
    FROM buy_signals
    WHERE created_at >= now() - interval '6 hours' AND status = 'rejected'
    GROUP BY 1 ORDER BY 2 DESC LIMIT 12
  `),
  decisionCoverage: await query(`
    SELECT count(*)::int signals,
      count(*) FILTER (WHERE decision_context_json IS NOT NULL)::int decision_contexts
    FROM buy_signals
    WHERE created_at >= now() - interval '6 hours'
  `),
  candidateCoverage: await query(`
    SELECT count(*)::int snapshots,
      count(*) FILTER (WHERE actual_unique_participants_5m IS NOT NULL)::int actual_participant_snapshots,
      count(DISTINCT token_address)::int tokens
    FROM candidate_market_snapshots
    WHERE observed_at >= now() - interval '6 hours'
  `),
  learningRuns: await query(`
    SELECT status, count(*)::int, max(started_at) latest
    FROM strategy_learning_runs
    WHERE started_at >= now() - interval '24 hours'
    GROUP BY status
  `),
  featureCoverage: await query(`
    SELECT count(*)::int current_outcomes, count(f.id)::int entry_features
    FROM trade_outcomes o
    LEFT JOIN trade_feature_snapshots f
      ON f.paper_position_id = o.paper_position_id AND f.snapshot_type = 'ENTRY'
    WHERE o.strategy_config_version_id = (
      SELECT id FROM strategy_config_versions WHERE status = 'ACTIVE' LIMIT 1
    )
  `),
  replayCoverage: await query(`
    SELECT count(*)::int completed,
      count(*) FILTER (WHERE replay_version IS NOT NULL)::int canonical,
      count(DISTINCT entry_regime)::int regimes
    FROM shadow_exit_trials WHERE status = 'COMPLETED'
  `),
  orderStates: await query(`
    SELECT status, count(*)::int FROM paper_orders GROUP BY status ORDER BY 2 DESC
  `),
  executionCoverage: await query(`
    SELECT count(*)::int fills,
      count(*) FILTER (WHERE execution_details_json IS NOT NULL)::int detailed,
      sum(fee_usd + network_fee_usd + routing_fee_usd)::numeric(12,4) costs
    FROM paper_fills
  `),
  timelineCoverage: await query(`
    SELECT count(DISTINCT paper_position_id)::int positions, count(*)::int observations
    FROM position_market_timeline
  `)
};

console.log(JSON.stringify(result, null, 2));
await prisma.$disconnect();
