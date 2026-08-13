import { prisma } from "../src/db/client.js";
import { tradeOutcomeRepository } from "../src/db/repositories/tradeOutcomeRepository.js";
import { tradeOutcomeLabelingService } from "../src/services/learning/tradeOutcomeLabelingService.js";

type CountRow = {
  closedPositions: number;
  mismatchedPositions: number;
};

const accuracyQuery = `
  SELECT
    count(*)::int AS "closedPositions",
    count(*) FILTER (
      WHERE abs(
        COALESCE(realized_return_pct, 0) -
        (COALESCE(realized_pnl_usd, 0) / NULLIF(initial_position_size_usd, 0) * 100)
      ) > 0.01
    )::int AS "mismatchedPositions"
  FROM paper_positions
  WHERE status NOT IN ('OPEN', 'PARTIALLY_CLOSED')
`;

const before = (await prisma.$queryRawUnsafe<CountRow[]>(accuracyQuery))[0];
const updatedPositions = await prisma.$executeRaw`
  UPDATE paper_positions
  SET realized_return_pct =
        (COALESCE(realized_pnl_usd, 0) / NULLIF(initial_position_size_usd, 0)) * 100,
      updated_at = now()
  WHERE status NOT IN ('OPEN', 'PARTIALLY_CLOSED')
    AND initial_position_size_usd > 0
`;

const positions = await prisma.$queryRaw<Array<{
  id: string;
  existingStrategyConfigVersionId: string | null;
}>>`
  SELECT p.id, o.strategy_config_version_id AS "existingStrategyConfigVersionId"
  FROM paper_positions p
  LEFT JOIN trade_outcomes o ON o.paper_position_id = p.id
  WHERE p.status NOT IN ('OPEN', 'PARTIALLY_CLOSED')
  ORDER BY COALESCE(p.closed_at, p.updated_at), p.id
`;

let relabeledOutcomes = 0;
let skippedPositions = 0;
for (const position of positions) {
  const analysis = await tradeOutcomeLabelingService.analyzePaperPosition(
    position.id,
    position.existingStrategyConfigVersionId
  );
  if (!analysis) {
    skippedPositions += 1;
    continue;
  }
  await tradeOutcomeRepository.upsert(analysis);
  relabeledOutcomes += 1;
}

const after = (await prisma.$queryRawUnsafe<CountRow[]>(accuracyQuery))[0];
console.log(JSON.stringify({
  before,
  updatedPositions,
  relabeledOutcomes,
  skippedPositions,
  after
}, null, 2));

await prisma.$disconnect();
