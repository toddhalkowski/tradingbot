import { prisma } from "../src/db/client.js";
const rows=await prisma.$queryRaw<Array<Record<string,unknown>>>`
 SELECT token_address "tokenAddress",evaluation_json#>>'{evaluation,entryProfile,selected}' profile,
 evaluation_json#>'{evaluation,failed}' failed,evaluation_json#>'{evaluation,activity}' activity,
 evaluation_json#>'{evaluation,v8Band}' band,created_at "createdAt"
 FROM v8_paper_decisions WHERE decision_schema_version='v8-optimized-organic-expansion-v5'
 AND evaluation_json#>>'{evaluation,entryProfile,selected}'<>'NONE' ORDER BY created_at`;
console.log(JSON.stringify(rows,null,2));await prisma.$disconnect();
