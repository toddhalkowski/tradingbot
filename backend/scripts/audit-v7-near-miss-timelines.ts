import { prisma } from "../src/db/client.js";
import { V5_DECISION_SCHEMA_VERSION } from "../src/services/learning/v5StrategyConstants.js";

async function main() {
  const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
    WITH latest AS (
      SELECT DISTINCT ON(lower(token_address))
        token_address,evaluation_json,liquidity_control_status,created_at
      FROM v5_paper_decisions
      WHERE decision_schema_version=${V5_DECISION_SCHEMA_VERSION}
      ORDER BY lower(token_address),created_at DESC
    )
    SELECT token_address AS "tokenAddress",created_at AS "decisionAt",
      evaluation_json->'failed' AS "failedChecks",
      evaluation_json->'recentWindow' AS "exactDecisionWindow",
      evaluation_json->'calculationDiagnostics' AS "calculationDiagnostics",
      liquidity_control_status AS "liquidityControlStatus"
    FROM latest
    ORDER BY jsonb_array_length(COALESCE(evaluation_json->'failed','[]'::jsonb)),created_at DESC
    LIMIT 10
  `;
  console.log(JSON.stringify(rows, (_key, value) => typeof value === "bigint" ? Number(value) : value, 2));
  await prisma.$disconnect();
}

main().catch(async (error) => {
  console.error(error);
  await prisma.$disconnect();
  process.exitCode = 1;
});
