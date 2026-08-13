import { prisma } from "../src/db/client.js";

for (const table of [
  "wallet_transactions",
  "buy_signal_reasons",
  "buy_signals",
  "wallet_tracking_metrics",
  "wallet_tracking_errors"
]) {
  await prisma.$executeRawUnsafe(`VACUUM (FULL, ANALYZE) ${table}`);
  console.log(`Reclaimed physical storage for ${table}.`);
}

await prisma.$disconnect();
