import { prisma } from "../src/db/client.js";

const tables = [
  "paper_accounts",
  "paper_positions",
  "paper_orders",
  "paper_fills",
  "paper_trade_events",
  "paper_trade_metrics",
  "trade_outcomes",
  "trade_feature_snapshots",
  "strategy_config_versions",
  "strategy_performance_metrics",
  "feature_performance_stats",
  "wallet_signal_performance",
  "wallet_transactions",
  "wallet_events",
  "wallet_ranking_snapshots",
  "tracked_wallets",
  "x_narrative_scans",
  "x_narrative_snapshots",
  "x_narrative_posts",
  "x_profile_reputations",
  "buy_signals",
  "buy_signal_reasons",
  "candidate_market_snapshots",
  "pair_metric_snapshots"
];

const existing = await prisma.$queryRaw<Array<{ tableName: string }>>`
  SELECT tablename AS "tableName"
  FROM pg_tables
  WHERE schemaname = 'public'
`;
const existingNames = new Set(existing.map((row) => row.tableName));
const counts: Record<string, number | "missing"> = {};

for (const table of tables) {
  if (!existingNames.has(table)) {
    counts[table] = "missing";
    continue;
  }
  const rows = await prisma.$queryRawUnsafe<Array<{ count: bigint }>>(
    `SELECT count(*)::bigint AS count FROM "${table}"`
  );
  counts[table] = Number(rows[0]?.count ?? 0);
}

console.log(JSON.stringify(counts, null, 2));
await prisma.$disconnect();
