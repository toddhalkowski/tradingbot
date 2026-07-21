import { prisma } from "../src/db/client.js";

const requiredTables = [
  "ai_decisions",
  "coins",
  "notifications",
  "portfolio",
  "price_history",
  "tokens",
  "dex_pairs",
  "alerts",
  "alert_metrics",
  "alert_rules",
  "settings",
  "trades",
  "wallets",
];

const rows = await prisma.$queryRaw<Array<{ table_name: string }>>`
  select table_name
  from information_schema.tables
  where table_schema = 'public'
    and table_name in ('ai_decisions', 'coins', 'notifications', 'portfolio', 'price_history', 'tokens', 'dex_pairs', 'alerts', 'alert_metrics', 'alert_rules', 'settings', 'trades', 'wallets')
  order by table_name
`;

const found = new Set(rows.map((row) => row.table_name));
const missing = requiredTables.filter((table) => !found.has(table));

if (missing.length > 0) {
  console.error(`Missing tables: ${missing.join(", ")}`);
  await prisma.$disconnect();
  process.exit(1);
}

console.log(`✅ Trading schema verified: ${rows.map((row) => row.table_name).join(", ")}`);

await prisma.$disconnect();
