import { prisma } from "../src/db/client.js";

async function query(sql: string) {
  return prisma.$queryRawUnsafe(sql);
}

async function main() {
  const [composition, gates, sources, failures, freshest, snapshotActivity, effectivePool, recentFunnels, sourceCooldowns] = await Promise.all([
    query(`
      WITH best_pair AS (
        SELECT DISTINCT ON (dp.token_id)
          dp.token_id,
          dp.pair_address,
          dp.pair_created_at,
          dp.market_cap,
          dp.fdv,
          dp.liquidity_usd,
          dp.volume_5m,
          COALESCE(dp.buys_5m, 0) + COALESCE(dp.sells_5m, 0) AS txns_5m,
          dp.updated_at
        FROM dex_pairs dp
        ORDER BY dp.token_id, dp.liquidity_usd DESC NULLS LAST, dp.updated_at DESC
      ), snap AS (
        SELECT token_address, COUNT(*)::int AS snapshot_count, MAX(observed_at) AS last_snapshot_at
        FROM candidate_market_snapshots
        GROUP BY token_address
      )
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE t.created_at >= NOW() - INTERVAL '6 hours')::int AS discovered_under_6h,
        COUNT(*) FILTER (WHERE t.created_at < NOW() - INTERVAL '6 hours' AND t.created_at >= NOW() - INTERVAL '24 hours')::int AS discovered_6_to_24h,
        COUNT(*) FILTER (WHERE t.created_at < NOW() - INTERVAL '24 hours')::int AS discovered_over_24h,
        COUNT(*) FILTER (WHERE bp.pair_created_at >= NOW() - INTERVAL '6 hours')::int AS pair_under_6h,
        COUNT(*) FILTER (WHERE bp.pair_created_at < NOW() - INTERVAL '6 hours' AND bp.pair_created_at >= NOW() - INTERVAL '24 hours')::int AS pair_6_to_24h,
        COUNT(*) FILTER (WHERE bp.pair_created_at < NOW() - INTERVAL '24 hours')::int AS pair_over_24h,
        COUNT(*) FILTER (WHERE
          COALESCE(bp.market_cap, bp.fdv) BETWEEN 75000 AND 1500000
          AND bp.liquidity_usd >= 10000
          AND bp.volume_5m >= 1000
          AND bp.volume_5m >= bp.liquidity_usd * 0.03
          AND bp.txns_5m >= 10
        )::int AS currently_qualified,
        COUNT(*) FILTER (WHERE
          COALESCE(bp.market_cap, bp.fdv) BETWEEN 75000 AND 1500000
          AND bp.liquidity_usd >= 25000
          AND bp.volume_5m >= 1000
          AND bp.volume_5m >= bp.liquidity_usd * 0.03
          AND bp.txns_5m >= 10
        )::int AS qualified_preferred_liquidity,
        COUNT(*) FILTER (WHERE COALESCE(s.snapshot_count, 0) >= 4)::int AS snapshots_4_plus,
        COUNT(*) FILTER (WHERE COALESCE(s.snapshot_count, 0) BETWEEN 1 AND 3)::int AS snapshots_1_to_3,
        COUNT(*) FILTER (WHERE COALESCE(s.snapshot_count, 0) = 0)::int AS snapshots_zero,
        ROUND(AVG(COALESCE(s.snapshot_count, 0))::numeric, 2) AS avg_snapshots,
        COUNT(*) FILTER (WHERE t.updated_at < NOW() - INTERVAL '15 minutes')::int AS token_stale_15m,
        COUNT(*) FILTER (WHERE bp.updated_at < NOW() - INTERVAL '15 minutes')::int AS pair_stale_15m,
        COUNT(*) FILTER (WHERE h.deprioritized_until > NOW())::int AS actively_deprioritized,
        COUNT(*) FILTER (WHERE h.consecutive_failure_count >= 3)::int AS repeated_failures
      FROM tokens t
      LEFT JOIN best_pair bp ON bp.token_id = t.id
      LEFT JOIN snap s ON s.token_address = t.token_address
      LEFT JOIN candidate_discovery_health h ON h.token_address = t.token_address
    `),
    query(`
      WITH best_pair AS (
        SELECT DISTINCT ON (dp.token_id)
          dp.token_id, dp.market_cap, dp.fdv, dp.liquidity_usd,
          dp.volume_5m, COALESCE(dp.buys_5m, 0) + COALESCE(dp.sells_5m, 0) AS txns_5m, dp.pair_created_at
        FROM dex_pairs dp
        ORDER BY dp.token_id, dp.liquidity_usd DESC NULLS LAST, dp.updated_at DESC
      )
      SELECT
        COUNT(*) FILTER (WHERE bp.token_id IS NULL)::int AS no_pair,
        COUNT(*) FILTER (WHERE COALESCE(bp.market_cap, bp.fdv, 0) < 75000)::int AS market_cap_low,
        COUNT(*) FILTER (WHERE COALESCE(bp.market_cap, bp.fdv, 0) > 1500000)::int AS market_cap_high,
        COUNT(*) FILTER (WHERE COALESCE(bp.liquidity_usd, 0) < 10000)::int AS liquidity_low,
        COUNT(*) FILTER (WHERE COALESCE(bp.volume_5m, 0) < 1000)::int AS volume_5m_low,
        COUNT(*) FILTER (WHERE COALESCE(bp.volume_5m, 0) < COALESCE(bp.liquidity_usd, 0) * 0.03)::int AS volume_liquidity_ratio_low,
        COUNT(*) FILTER (WHERE COALESCE(bp.txns_5m, 0) < 10)::int AS transactions_low,
        COUNT(*) FILTER (WHERE bp.pair_created_at > NOW() - INTERVAL '15 minutes')::int AS too_new_under_15m,
        COUNT(*) FILTER (WHERE bp.pair_created_at < NOW() - INTERVAL '24 hours')::int AS too_old_over_24h
      FROM tokens t
      LEFT JOIN best_pair bp ON bp.token_id = t.id
    `),
    query(`
      SELECT
        source,
        COUNT(DISTINCT token_address)::int AS unique_tokens,
        COUNT(DISTINCT token_address) FILTER (WHERE first_discovered_at >= NOW() - INTERVAL '24 hours')::int AS newly_seen_24h,
        COALESCE(SUM(observation_count), 0)::int AS observations,
        COALESCE(SUM(fresh_observation_count), 0)::int AS fresh_observations,
        COALESCE(SUM(qualified_observation_count), 0)::int AS qualified_observations,
        COUNT(*) FILTER (WHERE was_ever_qualified)::int AS unique_ever_qualified,
        ROUND((COUNT(*) FILTER (WHERE was_ever_qualified)::numeric / NULLIF(COUNT(*), 0)) * 100, 1) AS unique_qualified_rate_pct,
        MAX(last_discovered_at) AS last_seen_at
      FROM candidate_discovery_sources
      WHERE last_discovered_at >= NOW() - INTERVAL '24 hours'
      GROUP BY source
      ORDER BY unique_ever_qualified DESC, newly_seen_24h DESC, observations DESC
    `),
    query(`
      SELECT
        COALESCE(last_failure_group, 'NONE') AS reason,
        COUNT(*)::int AS tokens,
        MAX(last_evaluated_at) AS latest
      FROM candidate_discovery_health
      WHERE consecutive_failure_count > 0
      GROUP BY COALESCE(last_failure_group, 'NONE')
      ORDER BY tokens DESC
      LIMIT 15
    `),
    query(`
      WITH best_pair AS (
        SELECT DISTINCT ON (dp.token_id)
          dp.token_id, dp.pair_created_at, dp.market_cap, dp.fdv,
          dp.liquidity_usd, dp.volume_5m, COALESCE(dp.buys_5m, 0) + COALESCE(dp.sells_5m, 0) AS txns_5m
        FROM dex_pairs dp
        ORDER BY dp.token_id, dp.liquidity_usd DESC NULLS LAST, dp.updated_at DESC
      ), snap AS (
        SELECT token_address, COUNT(*)::int AS snapshots
        FROM candidate_market_snapshots GROUP BY token_address
      )
      SELECT
        t.symbol, t.token_address AS address, t.created_at AS first_discovered_at,
        bp.pair_created_at,
        ROUND(COALESCE(bp.market_cap, bp.fdv, 0)::numeric, 0) AS market_cap,
        ROUND(COALESCE(bp.liquidity_usd, 0)::numeric, 0) AS liquidity,
        ROUND(COALESCE(bp.volume_5m, 0)::numeric, 0) AS volume_5m,
        bp.txns_5m,
        COALESCE(s.snapshots, 0) AS snapshots,
        (COALESCE(bp.market_cap, bp.fdv) BETWEEN 75000 AND 1500000
          AND bp.liquidity_usd >= 10000 AND bp.volume_5m >= 1000
          AND bp.volume_5m >= bp.liquidity_usd * 0.03 AND bp.txns_5m >= 10) AS qualified_now
      FROM tokens t
      LEFT JOIN best_pair bp ON bp.token_id = t.id
      LEFT JOIN snap s ON s.token_address = t.token_address
      ORDER BY t.created_at DESC
      LIMIT 20
    `),
    query(`
      SELECT
        COUNT(*) FILTER (WHERE observed_at >= NOW() - INTERVAL '5 minutes')::int AS snapshots_5m,
        COUNT(DISTINCT token_address) FILTER (WHERE observed_at >= NOW() - INTERVAL '5 minutes')::int AS tokens_observed_5m,
        COUNT(DISTINCT token_address) FILTER (WHERE observed_at >= NOW() - INTERVAL '15 minutes')::int AS tokens_observed_15m,
        MAX(observed_at) AS latest_snapshot_at
      FROM candidate_market_snapshots
    `),
    query(`
      WITH best_pair AS (
        SELECT DISTINCT ON (dp.token_id) dp.token_id, dp.market_cap, dp.fdv,
          dp.liquidity_usd, dp.volume_5m,
          COALESCE(dp.buys_5m, 0) + COALESCE(dp.sells_5m, 0) AS txns_5m
        FROM dex_pairs dp
        ORDER BY dp.token_id, COALESCE(dp.volume_5m, 0) DESC,
          COALESCE(dp.liquidity_usd, 0) DESC, dp.updated_at DESC
      )
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE h.deprioritized_until > NOW())::int AS deprioritized,
        COUNT(*) FILTER (WHERE
          COALESCE(bp.market_cap, bp.fdv, 0) BETWEEN 75000 AND 1500000
          AND COALESCE(bp.liquidity_usd, 0) >= 10000
          AND COALESCE(bp.volume_5m, 0) >= 1000
          AND COALESCE(bp.volume_5m, 0) >= COALESCE(bp.liquidity_usd, 0) * 0.03
          AND COALESCE(bp.txns_5m, 0) >= 10
          AND COALESCE(h.deprioritized_until <= NOW(), true)
        )::int AS effective_qualified
      FROM tokens t
      LEFT JOIN best_pair bp ON bp.token_id = t.id
      LEFT JOIN candidate_discovery_health h ON h.token_address = t.token_address
    `),
    query(`
      SELECT recovery_mode, discovered, selected_for_enrichment, enriched,
        age_valid, market_cap_passed, liquidity_passed, activity_passed,
        stored, genuinely_new, v4_previously_evaluated,
        lane_counts_json, created_at
      FROM candidate_discovery_funnel_runs
      ORDER BY created_at DESC
      LIMIT 10
    `),
    query(`
      SELECT source, consecutive_unproductive_cycles, cooldown_until,
        last_cycle_observed, last_cycle_new_qualified,
        last_cycle_existing_results, last_cycle_at
      FROM candidate_discovery_source_health
      ORDER BY cooldown_until DESC NULLS LAST, consecutive_unproductive_cycles DESC, source
    `),
  ]);

  console.log(JSON.stringify({
    auditedAt: new Date().toISOString(),
    composition,
    gateFailuresNotMutuallyExclusive: gates,
    sourcesLast24h: sources,
    discoveryFailures: failures,
    freshest20: freshest,
    snapshotActivity,
    effectivePool,
    recentFunnels,
    sourceCooldowns,
  }, (_, value) => typeof value === "bigint" ? Number(value) : value, 2));
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
