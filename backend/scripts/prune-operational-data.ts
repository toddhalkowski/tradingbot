import { prisma } from "../src/db/client.js";

const result: Record<string, number> = {};

result.candidateSnapshots = await prisma.$executeRaw`
  DELETE FROM candidate_market_snapshots
  WHERE observed_at < now() - interval '48 hours'
`;

result.pairSnapshots = await prisma.$executeRaw`
  DELETE FROM pair_metric_snapshots
  WHERE observed_at < now() - interval '72 hours'
`;

result.compactedWalletPayloads = await prisma.$executeRaw`
  UPDATE wallet_transactions
  SET raw_transaction_json = jsonb_build_object('archivedAfterParse', true)
  WHERE raw_transaction_json IS NOT NULL
    AND pg_column_size(raw_transaction_json) > 512
`;

result.repeatedRejections = await prisma.$executeRaw`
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
        AND created_at < now() - interval '30 minutes'
    ) ranked
    WHERE duplicate_rank > 1
  ) duplicate
  WHERE signal.id = duplicate.id
    AND NOT EXISTS (SELECT 1 FROM paper_positions position WHERE position.buy_signal_id = signal.id)
    AND NOT EXISTS (SELECT 1 FROM paper_orders paper_order WHERE paper_order.buy_signal_id = signal.id)
`;

result.oldSignals = await prisma.$executeRaw`
  DELETE FROM buy_signals signal
  WHERE signal.id NOT IN (
    SELECT id FROM buy_signals ORDER BY created_at DESC LIMIT 500
  )
  AND NOT EXISTS (SELECT 1 FROM paper_positions position WHERE position.buy_signal_id = signal.id)
  AND NOT EXISTS (SELECT 1 FROM paper_orders paper_order WHERE paper_order.buy_signal_id = signal.id)
`;

console.log(JSON.stringify(result, null, 2));
await prisma.$disconnect();
