import { prisma } from "../db/client.js";

function failureGroup(rejectionReason: string | null | undefined) {
  if (!rejectionReason) return null;
  if (/liquidity is below|liquidity.*(?:falling|declining|collapse)/i.test(rejectionReason)) return "LIQUIDITY";
  if (/volume is below|volume.*(?:fading|insufficient|died)|below 3% of liquidity/i.test(rejectionReason)) return "VOLUME";
  return null;
}

export const candidateDiscoveryHealthService = {
  async latestFunnelAt() {
    const rows = await prisma.$queryRaw<Array<{ createdAt: Date | null }>>`
      SELECT max(created_at) AS "createdAt"
      FROM candidate_discovery_funnel_runs
    `;
    return rows[0]?.createdAt ?? null;
  },

  async recordEvaluation(input: { tokenAddress: string; rejectionReason?: string | null; passed: boolean }) {
    const group = input.passed ? null : failureGroup(input.rejectionReason);
    await prisma.$executeRaw`
      INSERT INTO candidate_discovery_health (
        token_address, last_failure_group, consecutive_failure_count,
        liquidity_failure_count, volume_failure_count, last_evaluated_at,
        last_passed_at, deprioritized_until
      ) VALUES (
        ${input.tokenAddress}, ${group}::text, ${group ? 1 : 0},
        ${group === "LIQUIDITY" ? 1 : 0}, ${group === "VOLUME" ? 1 : 0}, now(),
        ${input.passed ? new Date() : null}::timestamptz, NULL
      )
      ON CONFLICT (token_address) DO UPDATE SET
        last_failure_group = ${group}::text,
        consecutive_failure_count = CASE
          WHEN ${group}::text IS NULL THEN 0
          WHEN candidate_discovery_health.last_failure_group = ${group}::text
            AND date_bin(interval '5 minutes', candidate_discovery_health.last_evaluated_at, timestamptz '2001-01-01')
              = date_bin(interval '5 minutes', now(), timestamptz '2001-01-01')
          THEN candidate_discovery_health.consecutive_failure_count
          WHEN candidate_discovery_health.last_failure_group = ${group}::text
            AND candidate_discovery_health.last_evaluated_at >= now() - interval '20 minutes'
          THEN candidate_discovery_health.consecutive_failure_count + 1
          ELSE 1
        END,
        liquidity_failure_count = candidate_discovery_health.liquidity_failure_count +
          CASE WHEN ${group}::text = 'LIQUIDITY'
            AND date_bin(interval '5 minutes', candidate_discovery_health.last_evaluated_at, timestamptz '2001-01-01')
              < date_bin(interval '5 minutes', now(), timestamptz '2001-01-01') THEN 1 ELSE 0 END,
        volume_failure_count = candidate_discovery_health.volume_failure_count +
          CASE WHEN ${group}::text = 'VOLUME'
            AND date_bin(interval '5 minutes', candidate_discovery_health.last_evaluated_at, timestamptz '2001-01-01')
              < date_bin(interval '5 minutes', now(), timestamptz '2001-01-01') THEN 1 ELSE 0 END,
        last_evaluated_at = now(),
        last_passed_at = CASE WHEN ${input.passed} THEN now() ELSE candidate_discovery_health.last_passed_at END,
        deprioritized_until = CASE
          WHEN ${group}::text IS NULL THEN NULL
          WHEN candidate_discovery_health.last_failure_group = ${group}::text
            AND candidate_discovery_health.consecutive_failure_count >= 2
            AND date_bin(interval '5 minutes', candidate_discovery_health.last_evaluated_at, timestamptz '2001-01-01')
              < date_bin(interval '5 minutes', now(), timestamptz '2001-01-01')
            AND EXISTS (
              SELECT 1 FROM candidate_pool_memberships membership
              WHERE lower(membership.token_address)=lower(candidate_discovery_health.token_address)
                AND membership.activated_at <= now()-interval '20 minutes'
            )
            AND (SELECT count(*) FROM candidate_market_snapshots snapshot
              WHERE lower(snapshot.token_address)=lower(candidate_discovery_health.token_address)) >= 4
          THEN now() + interval '30 minutes'
          ELSE candidate_discovery_health.deprioritized_until
        END,
        updated_at = now()
    `;
  },

  async recordSources(rows: Array<{
    source: string; tokenAddress: string; fresh: boolean; qualified: boolean;
  }>) {
    for (const row of rows) {
      await prisma.$executeRaw`
        INSERT INTO candidate_discovery_sources (
          source, token_address, fresh_observation_count,
          qualified_observation_count, was_ever_qualified
        ) VALUES (
          ${row.source}, ${row.tokenAddress}, ${row.fresh ? 1 : 0},
          ${row.qualified ? 1 : 0}, ${row.qualified}
        )
        ON CONFLICT (source, token_address) DO UPDATE SET
          last_discovered_at = now(),
          observation_count = candidate_discovery_sources.observation_count + 1,
          fresh_observation_count = candidate_discovery_sources.fresh_observation_count + ${row.fresh ? 1 : 0},
          qualified_observation_count = candidate_discovery_sources.qualified_observation_count + ${row.qualified ? 1 : 0},
          was_ever_qualified = candidate_discovery_sources.was_ever_qualified OR ${row.qualified}
      `;
    }
  },

  async sourcePerformance() {
    return prisma.$queryRaw<Array<{
      source: string;
      observed: number;
      uniqueObserved: number;
      fresh: number;
      qualified: number;
      uniqueQualified: number;
      cooldownUntil: Date | null;
    }>>`
      SELECT source.source,
        sum(source.observation_count)::int AS observed,
        count(*)::int AS "uniqueObserved",
        sum(source.fresh_observation_count)::int AS fresh,
        sum(source.qualified_observation_count)::int AS qualified,
        count(*) FILTER (WHERE source.was_ever_qualified)::int AS "uniqueQualified",
        health.cooldown_until AS "cooldownUntil"
      FROM candidate_discovery_sources source
      LEFT JOIN candidate_discovery_source_health health ON health.source = source.source
      WHERE source.last_discovered_at >= now() - interval '7 days'
      GROUP BY source.source, health.cooldown_until
    `;
  },

  async recordSourceCycles(rows: Array<{
    source: string;
    observed: number;
    newQualified: number;
    existingResults: number;
    historicallyRepetitiveAndUnproductive: boolean;
    cooldownEligible: boolean;
  }>) {
    for (const row of rows) {
      const unproductive = row.cooldownEligible && row.observed > 0 && row.newQualified === 0 &&
        ((row.observed >= 10 && row.existingResults / row.observed >= 0.8) ||
          row.historicallyRepetitiveAndUnproductive);
      await prisma.$executeRaw`
        INSERT INTO candidate_discovery_source_health (
          source, consecutive_unproductive_cycles, cooldown_until, last_cycle_at,
          last_cycle_observed, last_cycle_new_qualified, last_cycle_existing_results
        ) VALUES (
          ${row.source}, ${unproductive ? 1 : 0}, NULL, now(),
          ${row.observed}, ${row.newQualified}, ${row.existingResults}
        )
        ON CONFLICT (source) DO UPDATE SET
          consecutive_unproductive_cycles = CASE
            WHEN ${unproductive} THEN candidate_discovery_source_health.consecutive_unproductive_cycles + 1
            ELSE 0
          END,
          cooldown_until = CASE
            WHEN ${unproductive}
            THEN now() + CASE
              WHEN candidate_discovery_source_health.consecutive_unproductive_cycles + 1 >= 200 THEN interval '7 days'
              WHEN candidate_discovery_source_health.consecutive_unproductive_cycles + 1 >= 50 THEN interval '24 hours'
              WHEN candidate_discovery_source_health.consecutive_unproductive_cycles + 1 >= 10 THEN interval '6 hours'
              WHEN candidate_discovery_source_health.consecutive_unproductive_cycles + 1 >= 3 THEN interval '2 hours'
              ELSE interval '0 minutes'
            END
            WHEN NOT ${unproductive} THEN NULL
            ELSE candidate_discovery_source_health.cooldown_until
          END,
          last_cycle_at = now(),
          last_cycle_observed = ${row.observed},
          last_cycle_new_qualified = ${row.newQualified},
          last_cycle_existing_results = ${row.existingResults},
          updated_at = now()
      `;
    }
  },

  async recordFunnel(input: {
    recoveryMode: boolean;
    discovered: number;
    selectedForEnrichment: number;
    enriched: number;
    ageValid: number;
    marketCapPassed: number;
    liquidityPassed: number;
    activityPassed: number;
    stored: number;
    genuinelyNew: number;
    v4PreviouslyEvaluated: number;
    laneCounts: Record<string, number>;
    sourceCounts: Record<string, unknown>;
  }) {
    await prisma.$executeRaw`
      INSERT INTO candidate_discovery_funnel_runs (
        recovery_mode, discovered, selected_for_enrichment, enriched, age_valid,
        market_cap_passed, liquidity_passed, activity_passed, stored,
        genuinely_new, v4_previously_evaluated, lane_counts_json, source_counts_json
      ) VALUES (
        ${input.recoveryMode}, ${input.discovered}, ${input.selectedForEnrichment},
        ${input.enriched}, ${input.ageValid}, ${input.marketCapPassed},
        ${input.liquidityPassed}, ${input.activityPassed}, ${input.stored},
        ${input.genuinelyNew}, ${input.v4PreviouslyEvaluated},
        ${JSON.stringify(input.laneCounts)}::jsonb, ${JSON.stringify(input.sourceCounts)}::jsonb
      )
    `;
  }
};
