import { prisma } from "../src/db/client.js";

const rows = await prisma.$queryRaw<Array<{
  tableName: string;
  bytes: bigint;
  estimatedRows: bigint;
}>>`
  SELECT
    relname AS "tableName",
    pg_total_relation_size(relid)::bigint AS bytes,
    n_live_tup::bigint AS "estimatedRows"
  FROM pg_stat_user_tables
  ORDER BY pg_total_relation_size(relid) DESC
  LIMIT 20
`;

console.log(JSON.stringify(rows.map((row) => ({
  tableName: row.tableName,
  sizeMb: Number(row.bytes) / 1024 / 1024,
  estimatedRows: Number(row.estimatedRows)
})), null, 2));
await prisma.$disconnect();
