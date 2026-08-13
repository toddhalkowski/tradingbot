import { prisma } from "../src/db/client.js";

const apply = process.argv.includes("--apply");

const candidates = await prisma.$queryRaw<Array<{
  id: string;
  tokenAddress: string;
  pairAddress: string;
  entryLiquidityUsd: number;
  currentLiquidityUsd: number;
}>>`
  SELECT id, token_address AS "tokenAddress", pair_address AS "pairAddress",
    entry_liquidity_usd::float8 AS "entryLiquidityUsd",
    current_liquidity_usd::float8 AS "currentLiquidityUsd"
  FROM paper_positions
  WHERE strategy_lane = 'V5'
    AND exit_reason = 'V5_ADAPTIVE_EXIT'
    AND status NOT IN ('OPEN', 'PARTIALLY_CLOSED')
    AND entry_liquidity_usd > 0
    AND current_liquidity_usd <= entry_liquidity_usd * 0.6
`;

if (apply && candidates.length) {
  const ids = candidates.map((row) => row.id);
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`
      UPDATE paper_positions
      SET exit_reason = 'LIQUIDITY_COLLAPSE', updated_at = now()
      WHERE id = ANY(${ids}::uuid[])
    `;
    await tx.$executeRaw`
      UPDATE trade_outcomes
      SET exit_reason = 'LIQUIDITY_COLLAPSE', outcome_label = 'LIQUIDITY_COLLAPSE'
      WHERE paper_position_id = ANY(${ids}::uuid[])
    `;
  });
}

console.log(JSON.stringify({ mode: apply ? "APPLIED" : "DRY_RUN", count: candidates.length, candidates }, null, 2));
await prisma.$disconnect();
