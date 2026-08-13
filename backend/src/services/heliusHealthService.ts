import { prisma } from "../db/client.js";
import { env } from "../config/env.js";
import { heliusGovernorStatus } from "../integrations/solanaRead/heliusRequestGovernor.js";

let adminUsageCache: { expiresAt: number; value: Record<string, unknown> | null } = { expiresAt: 0, value: null };

async function providerReportedUsage() {
  if (!env.heliusApiKey || !env.heliusProjectId) return null;
  if (adminUsageCache.expiresAt > Date.now()) return adminUsageCache.value;
  try {
    const response = await fetch(`https://admin-api.helius.xyz/v0/admin/projects/${encodeURIComponent(env.heliusProjectId)}/usage`, {
      headers: { "X-Api-Key": env.heliusApiKey }
    });
    if (!response.ok) throw new Error(`Helius Admin usage failed: ${response.status}`);
    const value = await response.json() as Record<string, unknown>;
    adminUsageCache = { expiresAt: Date.now() + 15 * 60_000, value };
    const cycleCredits = Math.max(0, Number(value.creditsUsed ?? 0));
    await prisma.$executeRaw`
      INSERT INTO provider_usage_daily (
        provider, provider_reported_cycle_credit_count,
        provider_reported_baseline_credit_count, provider_reported_credit_count
      ) VALUES ('helius', ${cycleCredits}, ${cycleCredits}, 0)
      ON CONFLICT (provider, usage_date) DO UPDATE SET
        provider_reported_cycle_credit_count = ${cycleCredits},
        provider_reported_baseline_credit_count = COALESCE(
          provider_usage_daily.provider_reported_baseline_credit_count,
          GREATEST(0, ${cycleCredits} - provider_usage_daily.estimated_credit_count)
        ),
        provider_reported_credit_count = GREATEST(0, ${cycleCredits} - COALESCE(
          provider_usage_daily.provider_reported_baseline_credit_count,
          GREATEST(0, ${cycleCredits} - provider_usage_daily.estimated_credit_count)
        )),
        updated_at = now()
    `;
    return value;
  } catch {
    adminUsageCache = { expiresAt: Date.now() + 5 * 60_000, value: null };
    return null;
  }
}

export const heliusHealthService = {
  startDailyReconciliation() {
    void providerReportedUsage();
    return setInterval(() => { void providerReportedUsage(); }, 6 * 60 * 60_000);
  },

  async status() {
    const reportedUsage = await providerReportedUsage();
    const [usageRows, coverageRows, walletRows, validationRows, outcomeRows, sampleRows] = await Promise.all([
      prisma.$queryRaw<Array<Record<string, unknown>>>`
        SELECT request_count AS "requestCount", external_request_count AS "externalRequests",
          estimated_credit_count AS "estimatedCredits", provider_reported_credit_count AS "providerReportedCredits",
          cache_hit_count AS "cacheHits", budget_blocked_count AS "budgetBlocked",
          provider_failure_count AS "providerFailures", error_count AS "errors",
          rate_limit_count AS "rateLimits", processing_failure_count AS "processingFailures",
          last_rate_limit_at AS "lastRateLimitAt",
          provider_reported_cycle_credit_count AS "providerReportedCycleCredits",
          provider_reported_baseline_credit_count AS "providerReportedBaselineCredits",
          open_position_request_count AS "openPositionRequests",
          entry_candidate_request_count AS "entryCandidateRequests",
          qualified_wallet_request_count AS "qualifiedWalletRequests",
          enrichment_request_count AS "generalEnrichmentRequests",
          method_usage_json AS "methodUsage", last_success_at AS "lastSuccessAt",
          latency_total_ms::float AS "latencyTotalMs", latency_sample_count AS "latencySamples",
          latency_max_ms AS "latencyMaxMs", budget_limit AS "budgetLimit"
        FROM provider_usage_daily WHERE provider = 'helius' AND usage_date = CURRENT_DATE
      `,
      prisma.$queryRaw<Array<Record<string, unknown>>>`
        SELECT COUNT(*)::int AS "observations",
          COUNT(*) FILTER (WHERE participant_source LIKE 'helius%')::int AS "participantObservations",
          COUNT(*) FILTER (WHERE snapshot_json ->> 'participantConfidence' IN ('HIGH','MEDIUM')
            AND COALESCE((snapshot_json ->> 'participantCoveragePercent5m')::numeric, 0) >= 50
            AND COALESCE((snapshot_json ->> 'participantPaginationTruncated')::boolean, false) = false
            AND actual_unique_participants_5m IS NOT NULL)::int AS "usableParticipantObservations",
          COUNT(*) FILTER (WHERE snapshot_json ->> 'ownershipSource' LIKE 'helius%')::int AS "ownershipObservations",
          AVG(CASE WHEN snapshot_json ? 'participantCoveragePercent5m'
            THEN (snapshot_json ->> 'participantCoveragePercent5m')::numeric END)::float AS "averageCoveragePercent",
          COUNT(*) FILTER (WHERE (snapshot_json ->> 'participantPaginationTruncated')::boolean = true)::int AS "truncatedSamples"
        FROM candidate_market_snapshots WHERE observed_at >= now() - interval '24 hours'
      `,
      prisma.$queryRaw<Array<Record<string, unknown>>>`
        SELECT COUNT(*) FILTER (WHERE is_active AND NOT is_blacklisted
          AND tracking_status IN ('QUALIFIED_ACTIVE','QUALIFIED_SHADOW','MANUAL_PINNED','LEARNING_POLL'))::int AS "activeWallets",
          COUNT(*) FILTER (WHERE last_successful_poll_at >= now() - interval '3 hours')::int AS "recentSuccessfulPolls",
          COUNT(*) FILTER (WHERE provider_health_status = 'HEALTHY')::int AS "healthyWallets",
          MAX(last_successful_poll_at) AS "lastWalletPollAt"
        FROM tracked_wallets
      `,
      prisma.$queryRaw<Array<Record<string, unknown>>>`
        SELECT COUNT(*)::int AS "validatedSignals",
          COUNT(*) FILTER (WHERE is_match = true)::int AS "matches",
          COUNT(*) FILTER (WHERE is_match = false)::int AS "mismatches",
          COUNT(*) FILTER (WHERE is_match IS NOT NULL AND upper(signal_type) SIMILAR TO '%(OWNERSHIP|CREATOR|HOLDER|CONNECTED)%')::int AS "ownershipValidatedSignals",
          COUNT(*) FILTER (WHERE is_match = true AND upper(signal_type) SIMILAR TO '%(OWNERSHIP|CREATOR|HOLDER|CONNECTED)%')::int AS "ownershipMatches",
          COUNT(*) FILTER (WHERE is_match IS NOT NULL AND upper(signal_type) SIMILAR TO '%(PARTICIPANT|BUYER|SELLER)%')::int AS "participantValidatedSignals",
          COUNT(*) FILTER (WHERE is_match = true AND upper(signal_type) SIMILAR TO '%(PARTICIPANT|BUYER|SELLER)%')::int AS "participantMatches",
          CASE WHEN COUNT(*) FILTER (WHERE is_match IS NOT NULL) > 0
            THEN ROUND(100.0 * COUNT(*) FILTER (WHERE is_match = true) / COUNT(*) FILTER (WHERE is_match IS NOT NULL), 1)::float END AS "accuracyPercent"
        FROM helius_signal_validations
      `,
      prisma.$queryRaw<Array<Record<string, unknown>>>`
        WITH matched AS (
          SELECT DISTINCT ON (o.id) o.final_return_percent, o.realized_pnl_usd,
            s.snapshot_json ->> 'participantConfidence' AS participant_confidence,
            s.snapshot_json ->> 'ownershipSignalConfidence' AS ownership_confidence
          FROM trade_outcomes o
          JOIN trade_feature_snapshots f ON f.paper_position_id = o.paper_position_id AND f.snapshot_type = 'ENTRY'
          JOIN candidate_market_snapshots s ON lower(s.token_address) = lower(o.token_address)
            AND s.observed_at <= f.created_at
          WHERE s.participant_source LIKE 'helius%' OR s.snapshot_json ->> 'ownershipSource' LIKE 'helius%'
          ORDER BY o.id, s.observed_at DESC
        )
        SELECT COUNT(*)::int AS "matchedTrades",
          AVG(final_return_percent)::float AS "averageNetReturnPercent",
          SUM(realized_pnl_usd)::float AS "netProfitUsd",
          AVG(final_return_percent) FILTER (WHERE participant_confidence IN ('HIGH','MEDIUM'))::float AS "usableParticipantReturnPercent",
          AVG(final_return_percent) FILTER (WHERE ownership_confidence IN ('HIGH','MEDIUM'))::float AS "usableOwnershipReturnPercent"
        FROM matched
      `,
      prisma.$queryRaw<Array<Record<string, unknown>>>`
        SELECT COUNT(DISTINCT lower(token_address))::int AS "eligibleReferenceSamples"
        FROM token_onchain_observations o
        WHERE NOT EXISTS (
          SELECT 1 FROM helius_signal_validations v
          WHERE lower(v.token_address) = lower(o.token_address)
        )
      `
    ]);
    const usage = usageRows[0] ?? {};
    const estimatedCredits = Number(usage.estimatedCredits ?? 0);
    const providerReportedCredits = Number(usage.providerReportedCredits ?? 0);
    const methodUsage = usage.methodUsage && typeof usage.methodUsage === "object"
      ? usage.methodUsage as Record<string, { requests?: number; estimatedCredits?: number }>
      : {};
    const methodReconciliation = Object.fromEntries(Object.entries(methodUsage).map(([method, values]) => {
      const methodEstimatedCredits = Number(values.estimatedCredits ?? 0);
      return [method, {
        requests: Number(values.requests ?? 0),
        estimatedCredits: methodEstimatedCredits,
        reconciledProviderCredits: estimatedCredits > 0 && providerReportedCredits >= 0
          ? Math.round(providerReportedCredits * methodEstimatedCredits / estimatedCredits)
          : null
      }];
    }));
    const latencySamples = Number(usage.latencySamples ?? 0);
    const coverage = coverageRows[0] ?? {};
    const validation = validationRows[0] ?? {};
    const ownershipValidatedSignals = Number(validation.ownershipValidatedSignals ?? 0);
    const ownershipAccuracyPercent = ownershipValidatedSignals > 0
      ? Number(validation.ownershipMatches ?? 0) / ownershipValidatedSignals * 100 : null;
    const participantValidatedSignals = Number(validation.participantValidatedSignals ?? 0);
    const participantAccuracyPercent = participantValidatedSignals > 0
      ? Number(validation.participantMatches ?? 0) / participantValidatedSignals * 100 : null;
    const participantInfluenceAllowed = !env.onChainIntelligenceRecordOnly &&
      participantValidatedSignals >= 50 && (participantAccuracyPercent ?? 0) >= 90;
    const failureReasons = await prisma.$queryRaw<Array<{ reason: string; count: number }>>`
      SELECT reason, COUNT(*)::int AS count
      FROM candidate_market_snapshots s
      CROSS JOIN LATERAL jsonb_array_elements_text(COALESCE(s.snapshot_json -> 'participantMissingReasons', '[]'::jsonb)) reason
      WHERE s.observed_at >= now() - interval '24 hours'
      GROUP BY reason ORDER BY count DESC
    `;
    return {
      configured: Boolean(env.heliusApiKey),
      mode: env.onChainIntelligenceRecordOnly ? "OBSERVATIONAL" : "ACTIVE",
      lastSuccessfulRequestAt: usage.lastSuccessAt ?? null,
      usage: {
        ...usage,
        estimatedCredits,
        providerReportedCredits,
        estimatedVsReportedCreditDelta: providerReportedCredits - estimatedCredits,
        estimatedToReportedRatio: providerReportedCredits > 0
          ? Number((estimatedCredits / providerReportedCredits).toFixed(3)) : null,
        methodReconciliation,
        estimatedMonthlyCreditsAtCurrentRate: estimatedCredits * 30,
        averageLatencyMs: latencySamples ? Math.round(Number(usage.latencyTotalMs ?? 0) / latencySamples) : null,
        reconciliationStatus: usage.providerReportedCredits === null || usage.providerReportedCredits === undefined
          ? env.heliusProjectId ? "PROVIDER_USAGE_FETCH_FAILED" : "PROJECT_ID_REQUIRED" : "RECONCILED",
        providerBillingCycle: reportedUsage,
        governor: heliusGovernorStatus()
      },
      coverage24h: { ...coverage, failureReasons },
      walletPolling: walletRows[0] ?? {},
      validation: {
        ...validation,
        ...(sampleRows[0] ?? {}),
        ownershipAccuracyPercent,
        participantAccuracyPercent,
        participantValidationStatus: env.onChainIntelligenceRecordOnly ? "RECORD_ONLY"
          : participantValidatedSignals < 50 ? "INSUFFICIENT_SAMPLE"
            : (participantAccuracyPercent ?? 0) < 90 ? "ACCURACY_TOO_LOW" : "VALIDATED",
        ownershipValidationStatus: env.onChainIntelligenceRecordOnly ? "RECORD_ONLY"
          : ownershipValidatedSignals < 50 ? "INSUFFICIENT_SAMPLE"
            : (ownershipAccuracyPercent ?? 0) < 90 ? "ACCURACY_TOO_LOW" : "VALIDATED",
        targetSampleSize: 50,
        preferredSampleSize: 100,
        activeStrategyInfluenceAllowed: participantInfluenceAllowed
      },
      predictiveValue: outcomeRows[0] ?? {}
    };
  }
};
