import { prisma } from "../../db/client.js";

export const X_EVIDENCE_EXPERIMENT_VERSION = "prospective-exact-call-edge-v1";

export type AuthorEvidenceMetrics = {
  measuredCalls: number;
  uniqueTokens: number;
  reliableAnchorRate: number;
  earlyOrConfirmationRate: number;
  medianNetReturn1h: number | null;
  medianNetReturn6h: number | null;
  severeLossRate: number;
  adequateExitRate1h: number;
};

export function classifyAuthorEvidence(metrics: AuthorEvidenceMetrics) {
  if (metrics.measuredCalls < 10 || metrics.uniqueTokens < 5) return {
    status: "LEARNING",
    reason: `Needs at least 10 measured calls across five tokens (${metrics.measuredCalls}/10, ${metrics.uniqueTokens}/5).`
  } as const;
  if (metrics.reliableAnchorRate < 0.8) return { status: "INSUFFICIENT_DATA_QUALITY", reason: "Reliable posting-anchor coverage is below 80%." } as const;
  const profitable = (metrics.medianNetReturn1h ?? -Infinity) > 0 && (metrics.medianNetReturn6h ?? -Infinity) > 0;
  const timingUseful = metrics.earlyOrConfirmationRate >= 0.5;
  const riskAcceptable = metrics.severeLossRate <= 0.2 && metrics.adequateExitRate1h >= 0.8;
  return profitable && timingUseful && riskAcceptable
    ? { status: "PROVISIONALLY_USEFUL", reason: "Prospective timing, net returns, exit liquidity and severe-loss gates passed." } as const
    : { status: "NOT_USEFUL", reason: "One or more profitability, timing, liquidity or severe-loss gates failed." } as const;
}

export const xEvidenceExperimentService = {
  async register(input: {
    callId: string; postId: string; authorId: string; tokenAddress: string; tokenSymbol: string | null;
    associationType: "EXACT_ADDRESS" | "UNAMBIGUOUS_CASHTAG"; postType: string;
    mentionedAt: Date; detectedAt: Date; coordinated: boolean;
  }) {
    const independent = input.postType === "ORIGINAL" && !input.coordinated;
    await prisma.$executeRaw`
      INSERT INTO x_evidence_experiment_calls (
        call_id, post_id, author_id, token_address, token_symbol, association_type,
        post_type, cohort_version, mentioned_at, detected_at, detection_latency_seconds,
        coordinated, independently_eligible, strategy_influence_allowed
      ) VALUES (
        ${input.callId}::uuid, ${input.postId}, ${input.authorId}, ${input.tokenAddress}, ${input.tokenSymbol},
        ${input.associationType}, ${input.postType}, ${X_EVIDENCE_EXPERIMENT_VERSION}, ${input.mentionedAt}, ${input.detectedAt},
        ${Math.max(0, Math.round((input.detectedAt.getTime()-input.mentionedAt.getTime())/1000))},
        ${input.coordinated}, ${independent}, false
      ) ON CONFLICT (call_id) DO NOTHING
    `;
  },

  async sync() {
    const updated = await prisma.$executeRaw`
      UPDATE x_evidence_experiment_calls e SET
        measurement_status=c.measurement_completeness_status,
        reliable_anchor=COALESCE(c.posting_anchor_distance_seconds <= 900,false),
        timing_classification=c.timing_classification, timing_confidence=c.timing_confidence,
        net_return_5m_percent=c.net_return_5m_percent, net_return_15m_percent=c.net_return_15m_percent,
        net_return_1h_percent=c.net_return_1h_percent, net_return_6h_percent=c.net_return_6h_percent,
        net_return_24h_percent=c.net_return_24h_percent,
        exit_liquidity_sufficient_1h=c.exit_liquidity_sufficient_1h,
        exit_liquidity_sufficient_6h=c.exit_liquidity_sufficient_6h,
        exit_liquidity_sufficient_24h=c.exit_liquidity_sufficient_24h,
        maximum_drawdown_percent=c.max_drawdown_after_post_percent,
        last_synced_at=now(), updated_at=now()
      FROM x_profile_token_calls c WHERE c.id=e.call_id
    `;
    return { updated, cohortVersion: X_EVIDENCE_EXPERIMENT_VERSION, strategyInfluenceAllowed: false };
  },

  async summary() {
    const [funnel, authors] = await Promise.all([
      prisma.$queryRaw<Array<Record<string, unknown>>>`
        SELECT count(*)::int detected,
          count(*) FILTER (WHERE association_type='EXACT_ADDRESS')::int "exactAddressCalls",
          count(*) FILTER (WHERE independently_eligible)::int independent,
          count(*) FILTER (WHERE reliable_anchor)::int "reliableAnchors",
          count(*) FILTER (WHERE measurement_status='COMPLETE')::int complete,
          count(*) FILTER (WHERE measurement_status='PARTIAL')::int partial,
          count(*) FILTER (WHERE measurement_status='INSUFFICIENT_DATA')::int insufficient,
          round(avg(detection_latency_seconds),2)::float8 AS "averageDetectionLatencySeconds",
          count(DISTINCT author_id)::int authors, count(DISTINCT token_address)::int tokens,
          ${X_EVIDENCE_EXPERIMENT_VERSION}::text AS "cohortVersion", false AS "strategyInfluenceAllowed"
        FROM x_evidence_experiment_calls WHERE cohort_version=${X_EVIDENCE_EXPERIMENT_VERSION}
      `,
      prisma.$queryRaw<Array<Record<string, unknown>>>`
        WITH eligible AS (
          SELECT e.*, r.username FROM x_evidence_experiment_calls e
          LEFT JOIN x_profile_reputations r ON r.author_id=e.author_id
          WHERE e.cohort_version=${X_EVIDENCE_EXPERIMENT_VERSION} AND e.independently_eligible
        ), aggregated AS (
          SELECT author_id, max(username) username,
            count(*) FILTER (WHERE net_return_1h_percent IS NOT NULL)::int measured,
            count(DISTINCT token_address) FILTER (WHERE net_return_1h_percent IS NOT NULL)::int tokens,
            count(*) FILTER (WHERE reliable_anchor)::float8 / NULLIF(count(*),0) AS anchor_rate,
            count(*) FILTER (WHERE timing_classification IN ('EARLY_DISCOVERY','BREAKOUT_CONFIRMATION'))::float8 /
              NULLIF(count(*) FILTER (WHERE timing_classification IS NOT NULL),0) AS early_rate,
            percentile_cont(0.5) WITHIN GROUP (ORDER BY net_return_1h_percent) FILTER (WHERE net_return_1h_percent IS NOT NULL) AS median_1h,
            percentile_cont(0.5) WITHIN GROUP (ORDER BY net_return_6h_percent) FILTER (WHERE net_return_6h_percent IS NOT NULL) AS median_6h,
            count(*) FILTER (WHERE maximum_drawdown_percent <= -50)::float8 /
              NULLIF(count(*) FILTER (WHERE maximum_drawdown_percent IS NOT NULL),0) AS severe_rate,
            count(*) FILTER (WHERE exit_liquidity_sufficient_1h=true)::float8 /
              NULLIF(count(*) FILTER (WHERE exit_liquidity_sufficient_1h IS NOT NULL),0) AS exit_rate
          FROM eligible GROUP BY author_id
        ) SELECT author_id AS "authorId", username, measured AS "measuredCalls", tokens AS "uniqueTokens",
          coalesce(anchor_rate,0)::float8 AS "reliableAnchorRate", coalesce(early_rate,0)::float8 AS "earlyOrConfirmationRate",
          median_1h::float8 AS "medianNetReturn1h", median_6h::float8 AS "medianNetReturn6h",
          coalesce(severe_rate,0)::float8 AS "severeLossRate", coalesce(exit_rate,0)::float8 AS "adequateExitRate1h"
        FROM aggregated ORDER BY measured DESC, median_1h DESC NULLS LAST LIMIT 50
      `
    ]);
    return {
      funnel: funnel[0],
      authors: authors.map((row) => ({ ...row, classification: classifyAuthorEvidence({
        measuredCalls: Number(row.measuredCalls), uniqueTokens: Number(row.uniqueTokens),
        reliableAnchorRate: Number(row.reliableAnchorRate), earlyOrConfirmationRate: Number(row.earlyOrConfirmationRate),
        medianNetReturn1h: row.medianNetReturn1h === null ? null : Number(row.medianNetReturn1h),
        medianNetReturn6h: row.medianNetReturn6h === null ? null : Number(row.medianNetReturn6h),
        severeLossRate: Number(row.severeLossRate), adequateExitRate1h: Number(row.adequateExitRate1h)
      }) })),
      promotionRule: "Research only. At least 10 measured calls across five tokens; prefer 25-50 before future strategy consideration.",
      strategyInfluenceAllowed: false
    };
  }
};
