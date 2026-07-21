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
  lastBackfilledAt: Date | null;
  lastSeenAt: Date | null;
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
    row.trackingStatus === "ACTIVE_TOP" || row.trackingStatus === "ACTIVE_TOP_150" || row.trackingStatus === "MANUAL_PINNED" ? "Tracking" :
    row.trackingStatus === "LEARNING_ACTIVE" ? "Learning" :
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
  last_backfilled_at AS "lastBackfilledAt",
  last_seen_at AS "lastSeenAt",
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
        AND tracking_status IN ('ACTIVE_TOP', 'ACTIVE_TOP_150', 'MANUAL_PINNED', 'LEARNING_ACTIVE')
      ORDER BY is_manually_pinned DESC,
        CASE WHEN tracking_status = 'LEARNING_ACTIVE' THEN 1 ELSE 0 END,
        rank ASC NULLS LAST,
        wallet_score DESC
      LIMIT ${env.currentActiveWalletTarget}
    `;
  },

  async eligibleForRanking() {
    return prisma.$queryRaw<TrackedWalletRecord[]>`
      SELECT ${trackedWalletSelectSql}
      FROM tracked_wallets
      WHERE is_blacklisted = false
        AND is_active = true
        AND tracking_status IN ('ACTIVE_TOP', 'ACTIVE_TOP_150', 'MANUAL_PINNED', 'LEARNING_ACTIVE', 'NEEDS_MORE_DATA', 'CANDIDATE', 'PAUSED')
      ORDER BY is_manually_pinned DESC, wallet_score DESC, last_seen_at DESC NULLS LAST
    `;
  },

  async top() {
    return prisma.$queryRaw<TrackedWalletRecord[]>`
      SELECT ${trackedWalletSelectSql},
        (SELECT COUNT(*)::int FROM wallet_token_balances b WHERE b.wallet_id = tracked_wallets.id) AS "currentHoldings"
      FROM tracked_wallets
      WHERE tracking_status IN ('ACTIVE_TOP', 'ACTIVE_TOP_150', 'MANUAL_PINNED', 'LEARNING_ACTIVE')
        AND is_active = true
        AND is_blacklisted = false
      ORDER BY is_manually_pinned DESC,
        CASE WHEN tracking_status = 'LEARNING_ACTIVE' THEN 1 ELSE 0 END,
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
        estimated_win_rate = ${input.estimatedWinRate ?? null},
        rug_exposure_ratio = ${input.rugExposureRatio ?? null},
        stale_days = ${input.staleDays ?? null},
        parser_confidence_avg = ${input.parserConfidenceAvg ?? null},
        rejection_reason = ${input.rejectionReason ?? null},
        active_subscription = ${input.activeSubscription ?? false},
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
        COUNT(*) FILTER (WHERE tracking_status IN ('ACTIVE_TOP', 'ACTIVE_TOP_150', 'MANUAL_PINNED', 'LEARNING_ACTIVE') AND is_active = true AND is_blacklisted = false)::int AS "activeTrackedWalletCount",
        COUNT(*) FILTER (WHERE tracking_status IN ('ACTIVE_TOP', 'ACTIVE_TOP_150', 'MANUAL_PINNED') AND is_active = true AND is_blacklisted = false)::int AS "qualifiedActiveWalletCount",
        COUNT(*) FILTER (WHERE tracking_status = 'LEARNING_ACTIVE' AND is_active = true AND is_blacklisted = false)::int AS "learningActiveWalletCount",
        COUNT(*) FILTER (WHERE tracking_status = 'CANDIDATE')::int AS "candidateCount",
        COUNT(*) FILTER (WHERE tracking_status = 'NEEDS_MORE_DATA' OR ranking_label = 'NEEDS_MORE_DATA')::int AS "needsMoreDataWalletCount",
        COUNT(*) FILTER (WHERE tracking_status = 'PAUSED')::int AS "pausedWalletCount",
        COUNT(*) FILTER (WHERE rejection_reason IS NOT NULL AND tracking_status NOT IN ('NEEDS_MORE_DATA', 'LEARNING_ACTIVE'))::int AS "rejectedTrackedWalletCount",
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

  async updateSnapshot(walletId: string, solBalance: number, status?: string) {
    await prisma.$executeRaw`
      UPDATE tracked_wallets
      SET sol_balance = ${solBalance},
        tracking_status = COALESCE(${status ?? null}, tracking_status),
        last_seen_at = now(),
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

  async markBackfilled(walletId: string, signature?: string) {
    await prisma.$executeRaw`
      UPDATE tracked_wallets
      SET last_signature = COALESCE(${signature ?? null}, last_signature), last_backfilled_at = now(), updated_at = now()
      WHERE id = ${walletId}::uuid
    `;
  }
};
