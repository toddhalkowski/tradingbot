import { prisma } from "../src/db/client.js";

const [config, decisions, account] = await Promise.all([
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT config_json->>'releaseKey' release,config_json->>'decisionSchemaVersion' schema,status,created_at "createdAt"
    FROM strategy_config_versions
    WHERE config_json->>'releaseKey'='v8-balanced-independent-profiles-paper-v6'
    ORDER BY created_at DESC LIMIT 1`,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT count(*)::int evaluated,count(*) FILTER(WHERE decision_status='WOULD_BUY')::int accepted,
      max(created_at) "lastEvaluatedAt"
    FROM v8_paper_decisions WHERE decision_schema_version='v8-balanced-independent-profiles-v6'`,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT name,starting_balance_usd::float8 "startingBalanceUsd",max_position_size_usd::float8 "maxPositionUsd",
      max_open_positions "maxOpenPositions",max_total_exposure_usd::float8 "maxTotalExposureUsd"
    FROM paper_accounts WHERE name='V8 Optimized Paper Account' LIMIT 1`
]);
const recent = await prisma.$queryRaw<Array<Record<string, unknown>>>`
  SELECT token_address "tokenAddress",decision_status "decisionStatus",
    evaluation_json#>>'{evaluation,entryProfile,selected}' profile,
    evaluation_json#>'{evaluation,failed}' failed,
    evaluation_json#>'{evaluation,positionSizing}' sizing,created_at "createdAt"
  FROM v8_paper_decisions WHERE decision_schema_version='v8-balanced-independent-profiles-v6'
  ORDER BY created_at DESC LIMIT 12`;
console.log(JSON.stringify({ config: config[0] ?? null, decisions: decisions[0] ?? null, account: account[0] ?? null, recent }, null, 2));
await prisma.$disconnect();
