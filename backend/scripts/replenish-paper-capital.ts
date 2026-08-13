import { paperAccountService } from "../src/services/paperTrading/paperAccountService.js";
import { prisma } from "../src/db/client.js";

const apply = process.argv.includes("--apply");
const targetCashUsd = 250;
const before = await paperAccountService.summary();
const preview = {
  targetCashUsd,
  currentCashUsd: before.account.cashBalanceUsd,
  requiredDepositUsd: Number(Math.max(0, targetCashUsd - before.account.cashBalanceUsd).toFixed(2)),
  historicalTradesPreserved: true,
  v3StatisticsReset: false
};
const result = apply
  ? await paperAccountService.replenishTo(targetCashUsd, "Restore paper execution capital without resetting historical or V3 performance data.")
  : null;
console.log(JSON.stringify({ dryRun: !apply, preview, result }, null, 2));
await prisma.$disconnect();

