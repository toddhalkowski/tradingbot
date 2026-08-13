import { prisma } from "../db/client.js";
import { candidatePoolService } from "./candidatePoolService.js";
import { learningDataRetentionService } from "./learningDataRetentionService.js";

const RETAIN_BUY_SIGNALS = 2_000;
const RETAIN_STRATEGY_RUNS = 250;
const RETAIN_TRACKING_METRICS = 1_000;
const RETAIN_TRACKING_ERRORS = 250;

export const operationalDataRetentionService = {
  async prune() {
    // Run independently so one constrained table cannot roll back every other
    // cleanup when the database is near its storage limit.
    const compactedWalletPayloads = await prisma.$executeRaw`
      UPDATE wallet_transactions
      SET raw_transaction_json = jsonb_build_object('archivedAfterParse', true)
      WHERE raw_transaction_json IS NOT NULL
        AND pg_column_size(raw_transaction_json) > 512
    `;
    const abandonedBuyRuns = await prisma.$executeRaw`
      UPDATE buy_strategy_runs SET status = 'abandoned', finished_at = now()
      WHERE status = 'running' AND started_at < now() - interval '10 minutes'
    `;
    const abandonedLearningRuns = await prisma.$executeRaw`
      UPDATE strategy_learning_runs
      SET status = 'abandoned', finished_at = now(),
          notes = COALESCE(notes, 'Automatically closed by operational retention.')
      WHERE status = 'running' AND started_at < now() - interval '45 minutes'
    `;
    const legacyRejectedOrders = await prisma.$executeRaw`
      DELETE FROM paper_orders paper_order
      WHERE paper_order.status = 'REJECTED'
        AND paper_order.position_id IS NULL
        AND paper_order.created_at < now() - interval '30 days'
        AND paper_order.id NOT IN (
          SELECT id FROM paper_orders
          WHERE status = 'REJECTED'
          ORDER BY created_at DESC
          LIMIT 1000
        )
        AND NOT EXISTS (SELECT 1 FROM paper_fills fill WHERE fill.paper_order_id = paper_order.id)
        AND NOT EXISTS (SELECT 1 FROM paper_trade_events event WHERE event.paper_order_id = paper_order.id)
    `;
    const buySignals = await prisma.$executeRaw`
        DELETE FROM buy_signals signal
        WHERE signal.id NOT IN (
          SELECT id
          FROM buy_signals
          ORDER BY created_at DESC
          LIMIT ${RETAIN_BUY_SIGNALS}
        )
        AND NOT EXISTS (SELECT 1 FROM paper_positions position WHERE position.buy_signal_id = signal.id)
        AND NOT EXISTS (SELECT 1 FROM paper_orders paper_order WHERE paper_order.buy_signal_id = signal.id)
        AND NOT EXISTS (SELECT 1 FROM shadow_strategy_results shadow WHERE shadow.buy_signal_id = signal.id)
      `;
    const repeatedRejections = await prisma.$executeRaw`
        DELETE FROM buy_signals signal
        USING (
          SELECT id
          FROM (
            SELECT id,
              row_number() OVER (
                PARTITION BY lower(token_address), setup_type, COALESCE(rejection_reason, '')
                ORDER BY created_at DESC
              ) AS duplicate_rank
            FROM buy_signals
            WHERE status = 'rejected'
              AND created_at < now() - interval '24 hours'
          ) ranked
          WHERE ranked.duplicate_rank > 1
        ) duplicate
        WHERE signal.id = duplicate.id
          AND NOT EXISTS (SELECT 1 FROM paper_positions position WHERE position.buy_signal_id = signal.id)
          AND NOT EXISTS (SELECT 1 FROM paper_orders paper_order WHERE paper_order.buy_signal_id = signal.id)
          AND NOT EXISTS (SELECT 1 FROM shadow_strategy_results shadow WHERE shadow.buy_signal_id = signal.id)
      `;
    const rejectionSummaries = await prisma.$executeRaw`
      DELETE FROM buy_rejection_summaries
      WHERE bucket_start < now() - interval '30 days'
    `;
    const strategyRuns = await prisma.$executeRaw`
        DELETE FROM buy_strategy_runs run
        WHERE run.id NOT IN (
          SELECT id
          FROM buy_strategy_runs
          ORDER BY created_at DESC
          LIMIT ${RETAIN_STRATEGY_RUNS}
        )
      `;
    const trackingMetrics = await prisma.$executeRaw`
        DELETE FROM wallet_tracking_metrics metric
        WHERE metric.id NOT IN (
          SELECT id
          FROM wallet_tracking_metrics
          ORDER BY created_at DESC
          LIMIT ${RETAIN_TRACKING_METRICS}
        )
      `;
    const trackingErrors = await prisma.$executeRaw`
        DELETE FROM wallet_tracking_errors tracking_error
        WHERE tracking_error.id NOT IN (
          SELECT id
          FROM wallet_tracking_errors
          ORDER BY created_at DESC
          LIMIT ${RETAIN_TRACKING_ERRORS}
        )
      `;
    const candidateSnapshots = await prisma.$executeRaw`
        DELETE FROM candidate_market_snapshots
        WHERE observed_at < now() - interval '48 hours'
      `;
    const pairSnapshots = await prisma.$executeRaw`
      DELETE FROM pair_metric_snapshots
      WHERE observed_at < now() - interval '72 hours'
    `;

    const candidatePool = await candidatePoolService.prune();
    const learningData = await learningDataRetentionService.prune();
    return {
      compactedWalletPayloads,
      abandonedBuyRuns,
      abandonedLearningRuns,
      legacyRejectedOrders,
      buySignals,
      repeatedRejections,
      rejectionSummaries,
      strategyRuns,
      trackingMetrics,
      trackingErrors,
      candidateSnapshots,
      pairSnapshots,
      candidatePool,
      learningData
    };
  }
};
