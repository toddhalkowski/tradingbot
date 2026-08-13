import { prisma } from "../src/db/client.js";

const [strategy, repaired] = await Promise.all([
  prisma.$queryRaw<Array<{ release: string; schema: string; status: string; createdAt: Date }>>`
    SELECT config_json ->> 'releaseKey' AS release,
      config_json ->> 'decisionSchemaVersion' AS schema,
      status, created_at AS "createdAt"
    FROM strategy_config_versions
    WHERE config_json ->> 'releaseKey' = 'adaptive-breakout-risk-v5-shadow-2026-08-07-v6'
    ORDER BY created_at DESC LIMIT 1
  `,
  prisma.$queryRaw<Array<{ positionExitReason: string; outcomeExitReason: string | null; outcomeLabel: string | null }>>`
    SELECT p.exit_reason AS "positionExitReason", o.exit_reason AS "outcomeExitReason",
      o.outcome_label AS "outcomeLabel"
    FROM paper_positions p
    LEFT JOIN trade_outcomes o ON o.paper_position_id = p.id
    WHERE p.id = 'ec1bc63b-603a-4e20-bdab-28cc2a12ab02'::uuid
  `
]);

console.log(JSON.stringify({ strategy: strategy[0] ?? null, repaired: repaired[0] ?? null }, null, 2));
await prisma.$disconnect();
