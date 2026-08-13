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
      SELECT reason,SUM(rejection_count)::int AS count FROM wallet_rejection_summaries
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
    const routineRejection = input.rank === null && input.reason && /no verified meme|parser confidence|win rate|provider polling|globally unavailable|needs more/i.test(input.reason);
    if (routineRejection) {
      await prisma.$executeRaw`
        INSERT INTO wallet_rejection_summaries(reason,window_started_at,window_ended_at,rejection_count,unique_wallet_count,sample_wallet_addresses)
        VALUES (${input.reason},date_trunc('hour',now()),date_trunc('hour',now())+interval '1 hour',1,1,ARRAY[${input.address}]::text[])
        ON CONFLICT(reason,window_started_at) DO UPDATE SET rejection_count=wallet_rejection_summaries.rejection_count+1,
          unique_wallet_count=CASE WHEN ${input.address}=ANY(wallet_rejection_summaries.sample_wallet_addresses)
            THEN wallet_rejection_summaries.unique_wallet_count ELSE wallet_rejection_summaries.unique_wallet_count+1 END,
          sample_wallet_addresses=(SELECT ARRAY(SELECT DISTINCT value FROM unnest(wallet_rejection_summaries.sample_wallet_addresses||ARRAY[${input.address}]::text[]) value LIMIT 10))
      `;
    }
    await prisma.$executeRaw`
      INSERT INTO wallet_ranking_snapshots (wallet_id, address, rank, wallet_score, ranking_label, tracking_status, reason)
      SELECT ${input.walletId ?? null}::uuid, ${input.address}, ${input.rank ?? null}, ${input.walletScore}, ${input.rankingLabel}, ${input.trackingStatus}, ${input.reason ?? null}
      WHERE ${!routineRejection} OR NOT EXISTS (
        SELECT 1 FROM wallet_ranking_snapshots WHERE address=${input.address} AND reason=${input.reason ?? null}
          AND created_at >= now()-interval '6 hours'
      )
    `;
  }
};
