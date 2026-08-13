import pg from "pg";
import { createHash } from "node:crypto";

const { Client } = pg;
const sourceUrl = process.env.SOURCE_DATABASE_URL;
const targetUrl = process.env.TARGET_DATABASE_URL;

if (!sourceUrl || !targetUrl) {
  throw new Error("SOURCE_DATABASE_URL and TARGET_DATABASE_URL are required.");
}

function quoteIdentifier(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
}

async function tables(client: pg.Client) {
  const result = await client.query<{ table_name: string }>(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_type = 'BASE TABLE'
      AND table_name <> '_prisma_migrations'
    ORDER BY table_name
  `);
  return result.rows.map((row) => row.table_name);
}

async function digest(client: pg.Client, table: string) {
  const quoted = quoteIdentifier(table);
  const result = await client.query<Record<string, unknown>>(`SELECT * FROM ${quoted}`);
  const canonicalize = (value: unknown): unknown => {
    if (value instanceof Date) return value.toISOString();
    if (Buffer.isBuffer(value)) return value.toString("hex");
    if (Array.isArray(value)) return value.map(canonicalize);
    if (value && typeof value === "object") {
      return Object.fromEntries(
        Object.entries(value as Record<string, unknown>)
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([key, nested]) => [key, canonicalize(nested)])
      );
    }
    return value;
  };
  const rowHashes = result.rows.map((row) => {
    // Upserts legitimately refresh this metadata column.
    const { updated_at: _updatedAt, ...businessData } = row;
    return createHash("sha256")
      .update(JSON.stringify(canonicalize(businessData)))
      .digest("hex");
  }).sort();
  return {
    rowCount: result.rowCount ?? result.rows.length,
    contentDigest: createHash("sha256").update(rowHashes.join("")).digest("hex")
  };
}

async function criticalState(client: pg.Client) {
  const result = await client.query<{
    active_strategy_id: string | null;
    active_strategy_name: string | null;
    paper_account_id: string | null;
    paper_equity: string | null;
    position_count: string;
    order_count: string;
    wallet_event_count: string;
    narrative_scan_count: string;
  }>(`
    SELECT
      (SELECT id::text FROM strategy_config_versions WHERE status = 'ACTIVE' ORDER BY version DESC LIMIT 1)
        AS active_strategy_id,
      (SELECT name FROM strategy_config_versions WHERE status = 'ACTIVE' ORDER BY version DESC LIMIT 1)
        AS active_strategy_name,
      (SELECT id::text FROM paper_accounts WHERE is_active = true ORDER BY created_at LIMIT 1)
        AS paper_account_id,
      (SELECT total_equity_usd::text FROM paper_accounts WHERE is_active = true ORDER BY created_at LIMIT 1)
        AS paper_equity,
      (SELECT COUNT(*)::text FROM paper_positions) AS position_count,
      (SELECT COUNT(*)::text FROM paper_orders) AS order_count,
      (SELECT COUNT(*)::text FROM wallet_events) AS wallet_event_count,
      (SELECT COUNT(*)::text FROM x_narrative_scans) AS narrative_scan_count
  `);
  return result.rows[0];
}

const source = new Client({ connectionString: sourceUrl, ssl: { rejectUnauthorized: false } });
const target = new Client({ connectionString: targetUrl, ssl: { rejectUnauthorized: false } });

await Promise.all([source.connect(), target.connect()]);
try {
  // PostgreSQL renders timestamp values using the session time zone. Keep the
  // JSON representation canonical so databases in different regions hash alike.
  await Promise.all([
    source.query("SET TIME ZONE 'UTC'"),
    target.query("SET TIME ZONE 'UTC'")
  ]);

  const [sourceTables, targetTables] = await Promise.all([tables(source), tables(target)]);
  const sourceOnly = sourceTables.filter((table) => !targetTables.includes(table));
  const targetOnly = targetTables.filter((table) => !sourceTables.includes(table));
  const shared = sourceTables.filter((table) => targetTables.includes(table));
  const mismatches: Array<{
    table: string;
    source: Awaited<ReturnType<typeof digest>>;
    target: Awaited<ReturnType<typeof digest>>;
  }> = [];
  let totalRows = 0;

  for (const table of shared) {
    const [sourceDigest, targetDigest] = await Promise.all([
      digest(source, table),
      digest(target, table)
    ]);
    totalRows += sourceDigest.rowCount;
    if (
      sourceDigest.rowCount !== targetDigest.rowCount ||
      sourceDigest.contentDigest !== targetDigest.contentDigest
    ) {
      mismatches.push({ table, source: sourceDigest, target: targetDigest });
    }
  }

  const [sourceCritical, targetCritical] = await Promise.all([
    criticalState(source),
    criticalState(target)
  ]);
  const criticalMatches = JSON.stringify(sourceCritical) === JSON.stringify(targetCritical);
  const verified =
    sourceOnly.length === 0 &&
    targetOnly.length === 0 &&
    mismatches.length === 0 &&
    criticalMatches;

  console.log(JSON.stringify({
    verified,
    applicationTables: shared.length,
    totalRows,
    sourceOnly,
    targetOnly,
    contentMismatchCount: mismatches.length,
    contentMismatches: mismatches,
    criticalMatches,
    sourceCritical,
    targetCritical
  }, null, 2));

  if (!verified) process.exitCode = 1;
} finally {
  await Promise.allSettled([source.end(), target.end()]);
}
