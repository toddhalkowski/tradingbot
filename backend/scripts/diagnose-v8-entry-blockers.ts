import { prisma } from "../src/db/client.js";

const schema="v8-optimized-organic-expansion-v5";
const [uniqueGates, nearMisses, profiles, statuses] = await Promise.all([
  prisma.$queryRaw<Array<Record<string,unknown>>>`
    WITH latest AS (SELECT DISTINCT ON(token_address) token_address,evaluation_json,created_at
      FROM v8_paper_decisions WHERE decision_schema_version=${schema} ORDER BY token_address,created_at DESC),
    gates AS (SELECT token_address,jsonb_array_elements_text(COALESCE(evaluation_json#>'{evaluation,failed}','[]'::jsonb)) gate FROM latest)
    SELECT gate,count(*)::int tokens FROM gates GROUP BY gate ORDER BY tokens DESC`,
  prisma.$queryRaw<Array<Record<string,unknown>>>`
    WITH latest AS (SELECT DISTINCT ON(token_address) token_address,evaluation_json,created_at
      FROM v8_paper_decisions WHERE decision_schema_version=${schema} ORDER BY token_address,created_at DESC)
    SELECT token_address "tokenAddress",created_at "createdAt",
      evaluation_json#>>'{evaluation,entryProfile,selected}' profile,
      jsonb_array_length(COALESCE(evaluation_json#>'{evaluation,failed}','[]'::jsonb)) "failedCount",
      evaluation_json#>'{evaluation,failed}' failed,
      evaluation_json#>'{evaluation,activity}' activity,evaluation_json#>'{evaluation,v8Band}' band,
      evaluation_json#>'{evaluation,checks}' checks
    FROM latest ORDER BY jsonb_array_length(COALESCE(evaluation_json#>'{evaluation,failed}','[]'::jsonb)),created_at DESC LIMIT 20`,
  prisma.$queryRaw<Array<Record<string,unknown>>>`
    SELECT COALESCE(evaluation_json#>>'{evaluation,entryProfile,selected}','MISSING') profile,count(*)::int evaluations,
      count(DISTINCT token_address)::int tokens
    FROM v8_paper_decisions WHERE decision_schema_version=${schema} GROUP BY 1 ORDER BY evaluations DESC`,
  prisma.$queryRaw<Array<Record<string,unknown>>>`
    SELECT decision_status status,count(*)::int evaluations,count(DISTINCT token_address)::int tokens
    FROM v8_paper_decisions WHERE decision_schema_version=${schema} GROUP BY decision_status`
]);
const matchedProfiles=await prisma.$queryRaw<Array<Record<string,unknown>>>`
  SELECT token_address "tokenAddress",decision_status "decisionStatus",
    evaluation_json#>>'{evaluation,entryProfile,selected}' profile,
    evaluation_json#>'{evaluation,failed}' failed,evaluation_json#>'{evaluation,activity}' activity,
    evaluation_json#>'{evaluation,v8Band}' band,created_at "createdAt"
  FROM v8_paper_decisions WHERE decision_schema_version=${schema}
    AND evaluation_json#>>'{evaluation,entryProfile,selected}'<>'NONE' ORDER BY created_at`;
console.log(JSON.stringify({uniqueGates,profiles,statuses,matchedProfiles,nearMisses},null,2));
await prisma.$disconnect();
