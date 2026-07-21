import { coinIngestionService } from "../src/services/coinIngestionService.js";
import { prisma } from "../src/db/client.js";

const result = await coinIngestionService.cleanupInactiveCoins();

console.log(`✅ Coin cleanup complete. Deleted ${result.deleted} inactive coins.`);

await prisma.$disconnect();
