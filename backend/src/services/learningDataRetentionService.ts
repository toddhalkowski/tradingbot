import { prisma } from "../db/client.js";
import { EXIT_REPLAY_VERSION } from "./learning/exitStrategyReplayService.js";

type CountRow = { count: bigint };
const count = (rows: CountRow[]) => Number(rows[0]?.count ?? 0);

export const learningDataRetentionService = {
  async preview() {
    const [rejections, learningRuns, duplicateModels, providerDays, obsoleteReplays, staleOrders] = await Promise.all([
      prisma.$queryRaw<CountRow[]>`
        SELECT count(*)::bigint AS count FROM (
          SELECT signal.id,
            row_number() OVER (
              PARTITION BY lower(signal.token_address), signal.setup_type, COALESCE(signal.rejection_reason, '')
              ORDER BY signal.created_at DESC
            ) duplicate_rank
          FROM buy_signals signal
          WHERE signal.status = 'rejected'
            AND signal.created_at < now() - interval '24 hours'
            AND NOT EXISTS (SELECT 1 FROM paper_positions p WHERE p.buy_signal_id = signal.id)
            AND NOT EXISTS (SELECT 1 FROM paper_orders o WHERE o.buy_signal_id = signal.id)
            AND NOT EXISTS (SELECT 1 FROM shadow_strategy_results s WHERE s.buy_signal_id = signal.id)
        ) ranked WHERE duplicate_rank > 1
      `,
      prisma.$queryRaw<CountRow[]>`
        SELECT count(*)::bigint AS count
        FROM strategy_learning_runs
        WHERE status IN ('failed', 'abandoned')
          AND result_json IS NULL
          AND started_at < now() - interval '30 days'
      `,
      prisma.$queryRaw<CountRow[]>`
        SELECT count(*)::bigint AS count FROM (
          SELECT id, row_number() OVER (
            PARTITION BY strategy_hash, dataset_hash, model_name
            ORDER BY created_at DESC
          ) duplicate_rank
          FROM entry_risk_models
          WHERE strategy_hash IS NOT NULL AND dataset_hash IS NOT NULL
        ) ranked WHERE duplicate_rank > 1
      `,
      prisma.$queryRaw<CountRow[]>`
        SELECT count(*)::bigint AS count
        FROM provider_usage_daily
        WHERE usage_date < current_date - 90
      `,
      prisma.$queryRaw<CountRow[]>`
        SELECT count(*)::bigint AS count
        FROM shadow_exit_trials
        WHERE COALESCE(replay_version, '') <> ${EXIT_REPLAY_VERSION}
          AND completed_at < now() - interval '7 days'
      `,
      prisma.$queryRaw<CountRow[]>`
        SELECT count(*)::bigint AS count
        FROM paper_orders o
        WHERE o.status = 'PENDING_EXECUTION'
          AND o.created_at < now() - interval '30 minutes'
          AND NOT EXISTS (SELECT 1 FROM paper_fills f WHERE f.paper_order_id = o.id)
          AND NOT EXISTS (
            SELECT 1 FROM paper_positions p
            WHERE p.id = o.position_id AND p.status IN ('OPEN', 'PARTIALLY_CLOSED')
          )
      `
    ]);
    return {
      repeatedRejections: count(rejections),
      failedOrAbandonedLearningRuns: count(learningRuns),
      duplicateModels: count(duplicateModels),
      oldProviderDailySummaries: count(providerDays),
      obsoleteNoncanonicalReplays: count(obsoleteReplays),
      stalePendingOrders: count(staleOrders),
      protections: {
        tradesDeleted: false,
        fillsDeleted: false,
        timelinesDeleted: false,
        currentCanonicalReplaysDeleted: false,
        successfulLearningRunsDeleted: false,
        uniqueModelCohortsDeleted: false
      }
    };
  },

  async prune() {
    const before = await this.preview();
    const stalePendingOrders = await prisma.$executeRaw`
      UPDATE paper_orders o
      SET status = 'REJECTED',
          rejection_reason = COALESCE(rejection_reason, 'Expired by retention after remaining pending without a fill.'),
          execution_details_json = COALESCE(execution_details_json, '{}'::jsonb) ||
            jsonb_build_object('expiredByRetention', true, 'expiredAt', now()),
          updated_at = now()
      WHERE o.status = 'PENDING_EXECUTION'
        AND o.created_at < now() - interval '30 minutes'
        AND NOT EXISTS (SELECT 1 FROM paper_fills f WHERE f.paper_order_id = o.id)
        AND NOT EXISTS (
          SELECT 1 FROM paper_positions p
          WHERE p.id = o.position_id AND p.status IN ('OPEN', 'PARTIALLY_CLOSED')
        )
    `;
    const repeatedRejections = await prisma.$executeRaw`
      DELETE FROM buy_signals signal USING (
        SELECT id FROM (
          SELECT signal.id,
            row_number() OVER (
              PARTITION BY lower(signal.token_address), signal.setup_type, COALESCE(signal.rejection_reason, '')
              ORDER BY signal.created_at DESC
            ) duplicate_rank
          FROM buy_signals signal
          WHERE signal.status = 'rejected'
            AND signal.created_at < now() - interval '24 hours'
            AND NOT EXISTS (SELECT 1 FROM paper_positions p WHERE p.buy_signal_id = signal.id)
            AND NOT EXISTS (SELECT 1 FROM paper_orders o WHERE o.buy_signal_id = signal.id)
            AND NOT EXISTS (SELECT 1 FROM shadow_strategy_results s WHERE s.buy_signal_id = signal.id)
        ) ranked WHERE duplicate_rank > 1
      ) disposable WHERE signal.id = disposable.id
    `;
    const learningRuns = await prisma.$executeRaw`
      DELETE FROM strategy_learning_runs
      WHERE status IN ('failed', 'abandoned')
        AND result_json IS NULL
        AND started_at < now() - interval '30 days'
    `;
    const duplicateModels = await prisma.$executeRaw`
      DELETE FROM entry_risk_models model USING (
        SELECT id FROM (
          SELECT id, row_number() OVER (
            PARTITION BY strategy_hash, dataset_hash, model_name
            ORDER BY created_at DESC
          ) duplicate_rank
          FROM entry_risk_models
          WHERE strategy_hash IS NOT NULL AND dataset_hash IS NOT NULL
        ) ranked WHERE duplicate_rank > 1
      ) duplicate WHERE model.id = duplicate.id
    `;
    const providerDays = await prisma.$executeRaw`
      DELETE FROM provider_usage_daily WHERE usage_date < current_date - 90
    `;
    const obsoleteReplays = await prisma.$executeRaw`
      DELETE FROM shadow_exit_trials
      WHERE COALESCE(replay_version, '') <> ${EXIT_REPLAY_VERSION}
        AND completed_at < now() - interval '7 days'
    `;
    return {
      before,
      applied: {
        repeatedRejections,
        failedOrAbandonedLearningRuns: learningRuns,
        duplicateModels,
        oldProviderDailySummaries: providerDays,
        obsoleteNoncanonicalReplays: obsoleteReplays,
        stalePendingOrdersTransitionedToRejected: stalePendingOrders
      }
    };
  }
};
