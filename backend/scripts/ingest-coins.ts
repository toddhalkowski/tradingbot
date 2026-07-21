import { coinIngestionService } from "../src/services/coinIngestionService.js";
import { prisma } from "../src/db/client.js";

const summary = await coinIngestionService.ingestTrendingCoinsFromDexScreener();

console.log(
  `✅ Coin ingestion complete. Considered ${summary.considered}, stored ${summary.stored}, skipped ${summary.skipped}, price history rows ${summary.priceHistoryRows}.`
);

await prisma.$disconnect();
