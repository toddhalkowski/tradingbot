import { prisma } from "../src/db/client.js";

// These are rebuildable rolling buffers. Durable paper trades, fills, outcomes,
// wallet events, rankings, narratives, and learning tables are not touched.
await prisma.$executeRaw`TRUNCATE TABLE candidate_market_snapshots, pair_metric_snapshots`;

console.log("Cleared rebuildable rolling candidate and pair snapshot buffers.");
await prisma.$disconnect();
