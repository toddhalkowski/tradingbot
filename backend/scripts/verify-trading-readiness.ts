import { prisma } from "../src/db/client.js";

const [inventory] = await prisma.$queryRaw<Array<{
  tokens: bigint;
  pairs: bigint;
  freshPairs24h: bigint;
  candidateTokens: bigint;
  candidateSnapshots: bigint;
  candidateSnapshots10m: bigint;
  currentlyQualifiedPairs: bigint;
}>>`
  SELECT
    (SELECT count(*) FROM tokens)::bigint AS tokens,
    (SELECT count(*) FROM dex_pairs)::bigint AS pairs,
    (SELECT count(*) FROM dex_pairs WHERE pair_created_at >= now() - interval '24 hours')::bigint AS "freshPairs24h",
    (SELECT count(DISTINCT token_address) FROM candidate_market_snapshots)::bigint AS "candidateTokens",
    (SELECT count(*) FROM candidate_market_snapshots)::bigint AS "candidateSnapshots",
    (SELECT count(*) FROM candidate_market_snapshots WHERE observed_at >= now() - interval '10 minutes')::bigint AS "candidateSnapshots10m",
    (
      SELECT count(*)
      FROM dex_pairs
      WHERE pair_created_at BETWEEN now() - interval '24 hours' AND now() - interval '15 minutes'
        AND COALESCE(liquidity_usd, 0) >= 10000
        AND COALESCE(market_cap, fdv, 0) BETWEEN 75000 AND 1500000
        AND COALESCE(volume_5m, 0) >= 1000
        AND COALESCE(volume_5m, 0) >= COALESCE(liquidity_usd, 0) * 0.03
        AND COALESCE(buys_5m, 0) + COALESCE(sells_5m, 0) >= 10
    )::bigint AS "currentlyQualifiedPairs"
`;

const runs = await prisma.buyStrategyRun.findMany({
  orderBy: { startedAt: "desc" },
  take: 8
});

const positions = await prisma.paperPosition.groupBy({
  by: ["status"],
  _count: { _all: true }
});

console.log(JSON.stringify({
  inventory: Object.fromEntries(Object.entries(inventory).map(([key, value]) => [key, Number(value)])),
  recentRuns: runs.map((run) => ({
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
    evaluatedTokens: run.evaluatedTokens,
    rejectedCount: run.rejectedCount,
    errorCount: run.errorCount,
    buyNowCount: run.buyNowCount,
    strongWatchCount: run.strongWatchCount,
    status: run.status
  })),
  positions
}, null, 2));

await prisma.$disconnect();
