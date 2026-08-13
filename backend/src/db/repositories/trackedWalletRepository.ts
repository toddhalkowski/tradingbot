import { Prisma } from "@prisma/client";
import { prisma } from "../client.js";
import { env } from "../../config/env.js";

export type TrackedWalletRecord = {
  id: string;
  name: string;
  address: string;
  label: string | null;
  isActive: boolean;
  trackingStatus: string;
  rank: number | null;
  walletScore: number;
  rankingLabel: string;
  isManuallyPinned: boolean;
  isBlacklisted: boolean;
  activeSubscription: boolean;
  lastRankedAt: Date | null;
  lastPromotedAt: Date | null;
  lastDemotedAt: Date | null;
  shadowQualifiedAt: Date | null;
  dataQualityScore: number;
  memeTradeCount: number;
  profitableTradeCount: number;
  losingTradeCount: number;
  estimatedRealizedPnl: { toString(): string } | number | null;
  estimatedUnrealizedPnl: { toString(): string } | number | null;
  estimatedAverageRoi: { toString(): string } | number | null;
  estimatedWinRate: { toString(): string } | number | null;
  rugExposureRatio: { toString(): string } | number | null;
  staleDays: number | null;
  parserConfidenceAvg: number | null;
  lastSignature: string | null;
  pollContinuationBeforeSignature?: string | null;
  pollPendingNewestSignature?: string | null;
  lastMemeEventAt?: Date | null;
  memeTradeShare?: { toString(): string } | number | null;
  verifiedMemeTrades7d?: number;
  completedWalletOutcomes?: number;
  lastBackfilledAt: Date | null;
  lastSeenAt: Date | null;
  lastSuccessfulPollAt: Date | null;
  lastPollFailedAt: Date | null;
  providerHealthStatus: string;
  learningPollStartedAt: Date | null;
  learningSuccessfulPollCount: number;
  solBalance: { toString(): string } | number | null;
  totalTrades: number;
  winRate: { toString(): string } | number | null;
  averageRoi: { toString(): string } | number | null;
  realizedPnl: { toString(): string } | number | null;
  unrealizedPnl: { toString(): string } | number | null;
  confidenceScore: number | null;
  riskScore: number | null;
  rejectionReason: string | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
  currentHoldings?: number;
};

function toNumber(value: { toString(): string } | number | null | undefined) {
  if (value === null || value === undefined) return null;
  return Number(value.toString());
}

export function mapTrackedWallet(row: TrackedWalletRecord) {
  const status =
    ["QUALIFIED_ACTIVE", "ACTIVE_TOP", "ACTIVE_TOP_150", "MANUAL_PINNED"].includes(row.trackingStatus) ? "Tracking" :
    row.trackingStatus === "QUALIFIED_SHADOW" ? "Shadow qualified" :
    row.trackingStatus === "LEARNING_AUDIT" ? "Learning audit" :
    ["LEARNING_POLL", "LEARNING_ACTIVE"].includes(row.trackingStatus) ? "Learning" :
    row.trackingStatus === "NEEDS_MORE_DATA" ? "Needs more data" :
    row.trackingStatus === "CANDIDATE" ? "Watchlist" :
    row.trackingStatus === "BLACKLISTED" ? "Cooling" :
    row.isActive ? "Watchlist" : "Dormant";
  return {
    id: row.id,
    name: row.name,
    address: row.address,
    label: row.label,
    isActive: row.isActive,
    trackingStatus: row.trackingStatus,
    rank: row.rank,
    walletScore: row.walletScore,
    rankingLabel: row.rankingLabel,
    isManuallyPinned: row.isManuallyPinned,
    isBlacklisted: row.isBlacklisted,
    activeSubscription: row.activeSubscription,
    lastRankedAt: row.lastRankedAt?.toISOString() ?? null,
    lastPromotedAt: row.lastPromotedAt?.toISOString() ?? null,
    lastDemotedAt: row.lastDemotedAt?.toISOString() ?? null,
    shadowQualifiedAt: row.shadowQualifiedAt?.toISOString() ?? null,
    dataQualityScore: row.dataQualityScore,
    memeTradeCount: row.memeTradeCount,
    profitableTradeCount: row.profitableTradeCount,
    losingTradeCount: row.losingTradeCount,
    estimatedRealizedPnl: toNumber(row.estimatedRealizedPnl),
    estimatedUnrealizedPnl: toNumber(row.estimatedUnrealizedPnl),
    estimatedAverageRoi: toNumber(row.estimatedAverageRoi),
    estimatedWinRate: toNumber(row.estimatedWinRate),
    rugExposureRatio: toNumber(row.rugExposureRatio),
    staleDays: row.staleDays,
    parserConfidenceAvg: row.parserConfidenceAvg,
    status,
    lastSignature: row.lastSignature,
    lastBackfilledAt: row.lastBackfilledAt?.toISOString() ?? null,
    lastSeenAt: row.lastSeenAt?.toISOString() ?? null,
    lastSuccessfulPollAt: row.lastSuccessfulPollAt?.toISOString() ?? null,
    lastPollFailedAt: row.lastPollFailedAt?.toISOString() ?? null,
    providerHealthStatus: row.providerHealthStatus,
    learningPollStartedAt: row.learningPollStartedAt?.toISOString() ?? null,
    learningSuccessfulPollCount: row.learningSuccessfulPollCount,
    solBalance: toNumber(row.solBalance),
    totalTrades: row.totalTrades,
    winRate: toNumber(row.winRate) ?? 0,
    averageRoi: toNumber(row.averageRoi) ?? 0,
    realizedPnl: toNumber(row.realizedPnl),
    unrealizedPnl: toNumber(row.unrealizedPnl),
    confidenceScore: row.confidenceScore ?? 0,
    riskScore: row.riskScore ?? 0,
    rejectionReason: row.rejectionReason,
    notes: row.notes,
    currentHoldings: row.currentHoldings ?? 0,
    lastTradeAt: row.lastSeenAt?.toISOString() ?? row.createdAt.toISOString(),
    bestTrade: "Insufficient data",
    worstTrade: "Insufficient data",
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}

const trackedWalletSelect = `
  id,
  name,
  address,
  label,
  is_active AS "isActive",
  tracking_status AS "trackingStatus",
  rank,
  wallet_score AS "walletScore",
  ranking_label AS "rankingLabel",
  is_manually_pinned AS "isManuallyPinned",
  is_blacklisted AS "isBlacklisted",
  active_subscription AS "activeSubscription",
  last_ranked_at AS "lastRankedAt",
  last_promoted_at AS "lastPromotedAt",
  last_demoted_at AS "lastDemotedAt",
  shadow_qualified_at AS "shadowQualifiedAt",
  data_quality_score AS "dataQualityScore",
  meme_trade_count AS "memeTradeCount",
  profitable_trade_count AS "profitableTradeCount",
  losing_trade_count AS "losingTradeCount",
  estimated_realized_pnl AS "estimatedRealizedPnl",
  estimated_unrealized_pnl AS "estimatedUnrealizedPnl",
  estimated_average_roi AS "estimatedAverageRoi",
  estimated_win_rate AS "estimatedWinRate",
  rug_exposure_ratio AS "rugExposureRatio",
  stale_days AS "staleDays",
  parser_confidence_avg AS "parserConfidenceAvg",
  last_signature AS "lastSignature",
  poll_continuation_before_signature AS "pollContinuationBeforeSignature",
  poll_pending_newest_signature AS "pollPendingNewestSignature",
  last_backfilled_at AS "lastBackfilledAt",
  last_seen_at AS "lastSeenAt",
  last_successful_poll_at AS "lastSuccessfulPollAt",
  last_poll_failed_at AS "lastPollFailedAt",
  provider_health_status AS "providerHealthStatus",
  learning_poll_started_at AS "learningPollStartedAt",
  learning_successful_poll_count AS "learningSuccessfulPollCount",
  sol_balance AS "solBalance",
  total_trades AS "totalTrades",
  win_rate AS "winRate",
  average_roi AS "averageRoi",
  realized_pnl AS "realizedPnl",
  unrealized_pnl AS "unrealizedPnl",
  confidence_score AS "confidenceScore",
  risk_score AS "riskScore",
  rejection_reason AS "rejectionReason",
  notes,
  created_at AS "createdAt",
  updated_at AS "updatedAt"
`;
const trackedWalletSelectSql = Prisma.raw(trackedWalletSelect);

export const trackedWalletRepository = {
  async list() {
    return prisma.$queryRaw<TrackedWalletRecord[]>`
      SELECT
        ${trackedWalletSelectSql},
        (SELECT COUNT(*)::int FROM wallet_token_balances b WHERE b.wallet_id = tracked_wallets.id) AS "currentHoldings"
      FROM tracked_wallets
      ORDER BY rank ASC NULLS LAST, wallet_score DESC, last_seen_at DESC NULLS LAST, created_at DESC
    `;
  },

  async active() {
    return prisma.$queryRaw<TrackedWalletRecord[]>`
      SELECT
        ${trackedWalletSelectSql}
      FROM tracked_wallets
      WHERE is_active = true
        AND is_blacklisted = false
        AND (
          tracking_status IN ('QUALIFIED_ACTIVE', 'QUALIFIED_SHADOW', 'LEARNING_POLL', 'MANUAL_PINNED')
          OR (tracking_status = 'LEARNING_AUDIT' AND poll_continuation_before_signature IS NOT NULL)
        )
      ORDER BY is_manually_pinned DESC,
        CASE WHEN tracking_status = 'QUALIFIED_ACTIVE' THEN 0 WHEN tracking_status = 'QUALIFIED_SHADOW' THEN 1 ELSE 2 END,
        rank ASC NULLS LAST,
        wallet_score DESC
      LIMIT ${env.currentActiveWalletTarget}
    `;
  },

  async eligibleForRanking() {
    return prisma.$queryRaw<TrackedWalletRecord[]>`
      SELECT ${trackedWalletSelectSql},
        (SELECT wp.last_meme_event_at FROM wallet_day_trader_profiles wp
          WHERE wp.wallet_id = tracked_wallets.id) AS "lastMemeEventAt",
        (SELECT wp.meme_trade_share FROM wallet_day_trader_profiles wp
          WHERE wp.wallet_id = tracked_wallets.id) AS "memeTradeShare",
        (SELECT wp.verified_meme_trades_7d FROM wallet_day_trader_profiles wp
          WHERE wp.wallet_id = tracked_wallets.id) AS "verifiedMemeTrades7d",
        (SELECT wp.completed_outcomes FROM wallet_day_trader_profiles wp
          WHERE wp.wallet_id = tracked_wallets.id) AS "completedWalletOutcomes"
      FROM tracked_wallets
      WHERE is_blacklisted = false
        AND is_active = true
        AND tracking_status IN ('QUALIFIED_ACTIVE', 'QUALIFIED_SHADOW', 'LEARNING_POLL', 'LEARNING_AUDIT', 'MANUAL_PINNED', 'NEEDS_MORE_DATA', 'CANDIDATE', 'PAUSED')
      ORDER BY is_manually_pinned DESC, wallet_score DESC, last_seen_at DESC NULLS LAST
    `;
  },

  async top() {
    return prisma.$queryRaw<TrackedWalletRecord[]>`
      SELECT ${trackedWalletSelectSql},
        (SELECT COUNT(*)::int FROM wallet_token_balances b WHERE b.wallet_id = tracked_wallets.id) AS "currentHoldings"
      FROM tracked_wallets
      WHERE tracking_status IN ('QUALIFIED_ACTIVE', 'QUALIFIED_SHADOW', 'LEARNING_POLL', 'MANUAL_PINNED')
        AND is_active = true
        AND is_blacklisted = false
      ORDER BY is_manually_pinned DESC,
        CASE WHEN tracking_status = 'QUALIFIED_ACTIVE' THEN 0 WHEN tracking_status = 'QUALIFIED_SHADOW' THEN 1 ELSE 2 END,
        rank ASC NULLS LAST,
        wallet_score DESC
      LIMIT ${env.currentActiveWalletTarget}
    `;
  },

  async find(id: string) {
    const rows = await prisma.$queryRaw<TrackedWalletRecord[]>`
      SELECT
        ${trackedWalletSelectSql},
        (SELECT COUNT(*)::int FROM wallet_token_balances b WHERE b.wallet_id = tracked_wallets.id) AS "currentHoldings"
      FROM tracked_wallets
      WHERE id::text = ${id} OR address = ${id}
      LIMIT 1
    `;
    return rows[0];
  },

  async create(input: { name: string; address: string; label?: string; notes?: string }) {
    const rows = await prisma.$queryRaw<TrackedWalletRecord[]>`
      INSERT INTO tracked_wallets (name, address, label, notes, tracking_status)
      VALUES (${input.name}, ${input.address}, ${input.label ?? null}, ${input.notes ?? null}, 'CANDIDATE')
      ON CONFLICT (address) DO UPDATE SET
        name = EXCLUDED.name,
        label = COALESCE(EXCLUDED.label, tracked_wallets.label),
        notes = COALESCE(EXCLUDED.notes, tracked_wallets.notes),
        is_active = tracked_wallets.is_active,
        updated_at = now()
      RETURNING
        ${trackedWalletSelectSql}
    `;
    return rows[0];
  },

  async update(id: string, input: { name?: string; label?: string; notes?: string; isActive?: boolean }) {
    const current = await this.find(id);
    if (!current) return undefined;
    const rows = await prisma.$queryRaw<TrackedWalletRecord[]>`
      UPDATE tracked_wallets
      SET
        name = ${input.name ?? current.name},
        label = ${input.label ?? current.label},
        notes = ${input.notes ?? current.notes},
        is_active = ${input.isActive ?? current.isActive},
        updated_at = now()
      WHERE id = ${current.id}::uuid
      RETURNING
        ${trackedWalletSelectSql}
    `;
    return rows[0];
  },

  async updateRanking(id: string, input: {
    rank?: number | null;
    walletScore: number;
    rankingLabel: string;
    trackingStatus: string;
    dataQualityScore: number;
    memeTradeCount: number;
    profitableTradeCount: number;
    losingTradeCount: number;
    estimatedAverageRoi?: number | null;
    estimatedRealizedPnl?: number | null;
    estimatedWinRate?: number | null;
    rugExposureRatio?: number | null;
    staleDays?: number | null;
    parserConfidenceAvg?: number | null;
    rejectionReason?: string | null;
    promoted?: boolean;
    demoted?: boolean;
    activeSubscription?: boolean;
  }) {
    await prisma.$executeRaw`
      UPDATE tracked_wallets
      SET
        rank = ${input.rank ?? null},
        wallet_score = ${input.walletScore},
        ranking_label = ${input.rankingLabel},
        tracking_status = ${input.trackingStatus},
        data_quality_score = ${input.dataQualityScore},
        meme_trade_count = ${input.memeTradeCount},
        profitable_trade_count = ${input.profitableTradeCount},
        losing_trade_count = ${input.losingTradeCount},
        estimated_average_roi = ${input.estimatedAverageRoi ?? null},
        estimated_realized_pnl = ${input.estimatedRealizedPnl ?? null},
        estimated_win_rate = ${input.estimatedWinRate ?? null},
        rug_exposure_ratio = ${input.rugExposureRatio ?? null},
        stale_days = ${input.staleDays ?? null},
        parser_confidence_avg = ${input.parserConfidenceAvg ?? null},
        rejection_reason = ${input.rejectionReason ?? null},
        active_subscription = ${input.activeSubscription ?? false},
        learning_poll_started_at = CASE
          WHEN ${input.trackingStatus} = 'LEARNING_POLL' THEN COALESCE(learning_poll_started_at, now())
          ELSE NULL
        END,
        learning_successful_poll_count = CASE
          WHEN ${input.trackingStatus} = 'LEARNING_POLL' THEN
            CASE WHEN tracking_status = 'LEARNING_POLL' THEN learning_successful_poll_count ELSE 0 END
          ELSE 0
        END,
        shadow_qualified_at = CASE
          WHEN ${input.trackingStatus} = 'QUALIFIED_SHADOW' THEN COALESCE(shadow_qualified_at, now())
          WHEN ${input.trackingStatus} = 'QUALIFIED_ACTIVE' THEN shadow_qualified_at
          ELSE NULL
        END,
        last_ranked_at = now(),
        last_promoted_at = CASE WHEN ${input.promoted ?? false} THEN now() ELSE last_promoted_at END,
        last_demoted_at = CASE WHEN ${input.demoted ?? false} THEN now() ELSE last_demoted_at END,
        updated_at = now()
      WHERE id = ${id}::uuid
    `;
  },

  async setActiveSubscription(id: string, active: boolean) {
    await prisma.$executeRaw`
      UPDATE tracked_wallets
      SET active_subscription = ${active}, updated_at = now()
      WHERE id = ${id}::uuid
    `;
  },

  async pin(id: string) {
    await prisma.$executeRaw`
      UPDATE tracked_wallets
      SET is_manually_pinned = true,
        is_blacklisted = false,
        is_active = true,
        tracking_status = 'MANUAL_PINNED',
        updated_at = now()
      WHERE id::text = ${id} OR address = ${id}
    `;
    return this.find(id);
  },

  async unpin(id: string) {
    await prisma.$executeRaw`
      UPDATE tracked_wallets
      SET is_manually_pinned = false,
        tracking_status = 'CANDIDATE',
        active_subscription = false,
        updated_at = now()
      WHERE id::text = ${id} OR address = ${id}
    `;
    return this.find(id);
  },

  async blacklist(id: string) {
    await prisma.$executeRaw`
      UPDATE tracked_wallets
      SET is_blacklisted = true,
        is_manually_pinned = false,
        is_active = false,
        active_subscription = false,
        tracking_status = 'BLACKLISTED',
        updated_at = now()
      WHERE id::text = ${id} OR address = ${id}
    `;
    return this.find(id);
  },

  async counts() {
    const rows = await prisma.$queryRaw<Array<{
      activeTrackedWalletCount: number;
      qualifiedActiveWalletCount: number;
      learningActiveWalletCount: number;
      candidateCount: number;
      needsMoreDataWalletCount: number;
      pausedWalletCount: number;
      rejectedTrackedWalletCount: number;
      blacklistedWalletCount: number;
      activeSubscriptionCount: number;
    }>>`
      SELECT
        COUNT(*) FILTER (WHERE tracking_status IN ('QUALIFIED_ACTIVE', 'QUALIFIED_SHADOW', 'LEARNING_POLL', 'MANUAL_PINNED') AND is_active = true AND is_blacklisted = false)::int AS "activeTrackedWalletCount",
        COUNT(*) FILTER (WHERE tracking_status IN ('QUALIFIED_ACTIVE', 'MANUAL_PINNED') AND is_active = true AND is_blacklisted = false)::int AS "qualifiedActiveWalletCount",
        COUNT(*) FILTER (WHERE tracking_status = 'LEARNING_POLL' AND is_active = true AND is_blacklisted = false)::int AS "learningActiveWalletCount",
        COUNT(*) FILTER (WHERE tracking_status = 'CANDIDATE')::int AS "candidateCount",
        COUNT(*) FILTER (WHERE tracking_status = 'NEEDS_MORE_DATA' OR ranking_label = 'NEEDS_MORE_DATA')::int AS "needsMoreDataWalletCount",
        COUNT(*) FILTER (WHERE tracking_status = 'PAUSED')::int AS "pausedWalletCount",
        COUNT(*) FILTER (WHERE rejection_reason IS NOT NULL AND tracking_status NOT IN ('NEEDS_MORE_DATA', 'LEARNING_POLL'))::int AS "rejectedTrackedWalletCount",
        COUNT(*) FILTER (WHERE tracking_status = 'BLACKLISTED' OR is_blacklisted = true)::int AS "blacklistedWalletCount",
        COUNT(*) FILTER (WHERE active_subscription = true)::int AS "activeSubscriptionCount"
      FROM tracked_wallets
    `;
    return rows[0] ?? {
      activeTrackedWalletCount: 0,
      qualifiedActiveWalletCount: 0,
      learningActiveWalletCount: 0,
      candidateCount: 0,
      needsMoreDataWalletCount: 0,
      pausedWalletCount: 0,
      rejectedTrackedWalletCount: 0,
      blacklistedWalletCount: 0,
      activeSubscriptionCount: 0
    };
  },

  async funnel() {
    const rows = await prisma.$queryRaw<Array<Record<string, number>>>`
      SELECT
        (SELECT COUNT(*)::int FROM wallet_candidates) AS "discovered",
        COUNT(*) FILTER (WHERE tw.tracking_status = 'LEARNING_POLL')::int AS "bootstrapLearning",
        COUNT(*) FILTER (WHERE tw.last_successful_poll_at >= now() - interval '24 hours')::int AS "successfullyPolled",
        COUNT(*) FILTER (WHERE COALESCE(wp.verified_meme_trades, 0) > 0)::int AS "verifiedMemeActivity",
        COUNT(*) FILTER (WHERE COALESCE(wp.completed_outcomes, 0) > 0)::int AS "completedTokenOutcomes",
        COUNT(*) FILTER (WHERE COALESCE(wp.estimated_net_pnl_usd, 0) > 0)::int AS "profitableAfterCosts",
        COUNT(*) FILTER (WHERE tw.tracking_status = 'QUALIFIED_SHADOW')::int AS "shadowQualified",
        COUNT(*) FILTER (WHERE tw.tracking_status IN ('QUALIFIED_ACTIVE','MANUAL_PINNED'))::int AS "activelyQualified"
      FROM tracked_wallets tw
      LEFT JOIN wallet_day_trader_profiles wp ON wp.wallet_id = tw.id
    `;
    const rejected = await prisma.$queryRaw<Array<{ reason: string; count: number }>>`
      SELECT COALESCE(rejection_reason, 'UNSPECIFIED') AS reason, COUNT(*)::int AS count
      FROM tracked_wallets
      WHERE rejection_reason IS NOT NULL
      GROUP BY rejection_reason ORDER BY COUNT(*) DESC LIMIT 20
    `;
    return { ...(rows[0] ?? {}), rejectedByReason: rejected };
  },

  async updateSnapshot(walletId: string, solBalance: number, status?: string) {
    await prisma.$executeRaw`
      UPDATE tracked_wallets
      SET sol_balance = ${solBalance},
        tracking_status = COALESCE(${status ?? null}, tracking_status),
        last_seen_at = now(), last_successful_poll_at = now(),
        provider_health_status = 'HEALTHY',
        updated_at = now()
      WHERE id = ${walletId}::uuid
    `;
  },

  async markProcessed(walletId: string, signature: string) {
    await prisma.$executeRaw`
      UPDATE tracked_wallets
      SET last_signature = ${signature}, last_seen_at = now(), updated_at = now()
      WHERE id = ${walletId}::uuid
    `;
  },

  async savePollContinuation(walletId: string, input: { beforeSignature: string; pendingNewestSignature: string }) {
    await prisma.$executeRaw`
      UPDATE tracked_wallets
      SET poll_continuation_before_signature = ${input.beforeSignature},
        poll_pending_newest_signature = ${input.pendingNewestSignature},
        last_successful_poll_at = now(), provider_health_status = 'HEALTHY',
        learning_successful_poll_count = CASE
          WHEN tracking_status = 'LEARNING_POLL' THEN learning_successful_poll_count + 1
          ELSE learning_successful_poll_count
        END,
        updated_at = now()
      WHERE id = ${walletId}::uuid
    `;
  },

  async markPollSucceeded(walletId: string, newestSignature?: string) {
    await prisma.$executeRaw`
      UPDATE tracked_wallets
      SET last_signature = COALESCE(${newestSignature ?? null}, last_signature),
        poll_continuation_before_signature = NULL,
        poll_pending_newest_signature = NULL,
        last_successful_poll_at = now(), provider_health_status = 'HEALTHY',
        learning_successful_poll_count = CASE
          WHEN tracking_status = 'LEARNING_POLL' THEN learning_successful_poll_count + 1
          ELSE learning_successful_poll_count
        END,
        updated_at = now()
      WHERE id = ${walletId}::uuid
    `;
  },

  async markPollFailed(walletId: string) {
    await prisma.$executeRaw`
      UPDATE tracked_wallets
      SET last_poll_failed_at = now(), provider_health_status = 'FAILED', updated_at = now()
      WHERE id = ${walletId}::uuid
    `;
  },

  async refreshProviderLifecycle() {
    return prisma.$executeRaw`
      UPDATE tracked_wallets
      SET provider_health_status = CASE
        WHEN last_successful_poll_at IS NULL AND last_poll_failed_at IS NULL THEN 'UNTESTED'
        WHEN last_poll_failed_at IS NOT NULL
          AND (last_successful_poll_at IS NULL OR last_poll_failed_at > last_successful_poll_at) THEN 'FAILED'
        WHEN last_successful_poll_at < now() - interval '24 hours' THEN 'STALE'
        ELSE 'HEALTHY'
      END
      WHERE provider_health_status IS DISTINCT FROM CASE
        WHEN last_successful_poll_at IS NULL AND last_poll_failed_at IS NULL THEN 'UNTESTED'
        WHEN last_poll_failed_at IS NOT NULL
          AND (last_successful_poll_at IS NULL OR last_poll_failed_at > last_successful_poll_at) THEN 'FAILED'
        WHEN last_successful_poll_at < now() - interval '24 hours' THEN 'STALE'
        ELSE 'HEALTHY'
      END
    `;
  },

  async markBackfilled(walletId: string, signature?: string) {
    await prisma.$executeRaw`
      UPDATE tracked_wallets
      SET last_signature = COALESCE(${signature ?? null}, last_signature), last_backfilled_at = now(), updated_at = now()
      WHERE id = ${walletId}::uuid
    `;
  }
};
