import { prisma } from "../client.js";

export type WalletRankingRunRecord = {
  id: string;
  startedAt: Date;
  finishedAt: Date | null;
  evaluatedWallets: number;
  qualifiedWallets: number;
  rejectedWallets: number;
  promotedWallets: number;
  demotedWallets: number;
  activeWalletCount: number;
  targetWalletCount: number;
  maxWalletCount: number;
  errorCount: number;
  status: string;
  createdAt: Date;
};

export const walletRankingRepository = {
  async startRun() {
    const rows = await prisma.$queryRaw<WalletRankingRunRecord[]>`
      INSERT INTO wallet_ranking_runs (status)
      VALUES ('running')
      RETURNING
        id,
        started_at AS "startedAt",
        finished_at AS "finishedAt",
        evaluated_wallets AS "evaluatedWallets",
        qualified_wallets AS "qualifiedWallets",
        rejected_wallets AS "rejectedWallets",
        promoted_wallets AS "promotedWallets",
        demoted_wallets AS "demotedWallets",
        active_wallet_count AS "activeWalletCount",
        target_wallet_count AS "targetWalletCount",
        max_wallet_count AS "maxWalletCount",
        error_count AS "errorCount",
        status,
        created_at AS "createdAt"
    `;
    return rows[0];
  },

  async finishRun(id: string, input: {
    evaluatedWallets: number;
    qualifiedWallets?: number;
    rejectedWallets?: number;
    promotedWallets: number;
    demotedWallets: number;
    activeWalletCount: number;
    targetWalletCount?: number;
    maxWalletCount?: number;
    errorCount?: number;
    status?: string;
  }) {
    await prisma.$executeRaw`
      UPDATE wallet_ranking_runs
      SET finished_at = now(),
        evaluated_wallets = ${input.evaluatedWallets},
        qualified_wallets = ${input.qualifiedWallets ?? 0},
        rejected_wallets = ${input.rejectedWallets ?? 0},
        promoted_wallets = ${input.promotedWallets},
        demoted_wallets = ${input.demotedWallets},
        active_wallet_count = ${input.activeWalletCount},
        target_wallet_count = ${input.targetWalletCount ?? 20},
        max_wallet_count = ${input.maxWalletCount ?? 50},
        error_count = ${input.errorCount ?? 0},
        status = ${input.status ?? "completed"}
      WHERE id = ${id}::uuid
    `;
  },

  async latestRun() {
    const rows = await prisma.$queryRaw<WalletRankingRunRecord[]>`
      SELECT
        id,
        started_at AS "startedAt",
        finished_at AS "finishedAt",
        evaluated_wallets AS "evaluatedWallets",
        qualified_wallets AS "qualifiedWallets",
        rejected_wallets AS "rejectedWallets",
        promoted_wallets AS "promotedWallets",
        demoted_wallets AS "demotedWallets",
        active_wallet_count AS "activeWalletCount",
        target_wallet_count AS "targetWalletCount",
        max_wallet_count AS "maxWalletCount",
        error_count AS "errorCount",
        status,
        created_at AS "createdAt"
      FROM wallet_ranking_runs
      ORDER BY created_at DESC
      LIMIT 1
    `;
    return rows[0];
  },

  async recentRejectedReasons(limit = 10) {
    return prisma.$queryRaw<Array<{ address: string; reason: string | null; createdAt: Date }>>`
      SELECT address, reason, created_at AS "createdAt"
      FROM wallet_ranking_snapshots
      WHERE rank IS NULL
        AND reason IS NOT NULL
        AND reason <> 'Ranking refreshed.'
        AND ranking_label <> 'NEEDS_MORE_DATA'
        AND tracking_status <> 'LEARNING_ACTIVE'
        AND lower(reason) NOT LIKE 'needs more%'
      ORDER BY created_at DESC
      LIMIT ${limit}
    `;
  },

  async topRejectedReasons(limit = 5) {
    return prisma.$queryRaw<Array<{ reason: string; count: number }>>`
      SELECT reason, COUNT(*)::int AS count
      FROM wallet_ranking_snapshots
      WHERE rank IS NULL
        AND reason IS NOT NULL
        AND reason <> 'Ranking refreshed.'
        AND ranking_label <> 'NEEDS_MORE_DATA'
        AND tracking_status <> 'LEARNING_ACTIVE'
        AND lower(reason) NOT LIKE 'needs more%'
      GROUP BY reason
      ORDER BY count DESC, reason ASC
      LIMIT ${limit}
    `;
  },

  async createSnapshot(input: {
    walletId?: string | null;
    address: string;
    rank?: number | null;
    walletScore: number;
    rankingLabel: string;
    trackingStatus: string;
    reason?: string | null;
  }) {
    await prisma.$executeRaw`
      INSERT INTO wallet_ranking_snapshots (wallet_id, address, rank, wallet_score, ranking_label, tracking_status, reason)
      VALUES (${input.walletId ?? null}::uuid, ${input.address}, ${input.rank ?? null}, ${input.walletScore}, ${input.rankingLabel}, ${input.trackingStatus}, ${input.reason ?? null})
    `;
  }
};
