import { prisma } from "../src/db/client.js";
import { tradeOutcomeRepository } from "../src/db/repositories/tradeOutcomeRepository.js";
import { tradeOutcomeLabelingService } from "../src/services/learning/tradeOutcomeLabelingService.js";

const positions = await prisma.$queryRaw<Array<{
  id: string;
  strategyConfigVersionId: string | null;
}>>`
  SELECT p.id, o.strategy_config_version_id AS "strategyConfigVersionId"
  FROM paper_positions p
  JOIN trade_outcomes o ON o.paper_position_id = p.id
  WHERE p.status NOT IN ('OPEN', 'PARTIALLY_CLOSED')
  ORDER BY COALESCE(p.closed_at, p.updated_at), p.id
`;

let repaired = 0;
let skipped = 0;
for (const position of positions) {
  const analysis = await tradeOutcomeLabelingService.analyzePaperPosition(position.id, position.strategyConfigVersionId);
  if (!analysis) {
    skipped += 1;
    continue;
  }
  await tradeOutcomeRepository.upsert(analysis);
  repaired += 1;
}

console.log(JSON.stringify({ examined: positions.length, repaired, skipped }, null, 2));
await prisma.$disconnect();
