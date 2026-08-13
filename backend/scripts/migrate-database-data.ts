import pg from "pg";

const { Client } = pg;
const sourceUrl = process.env.SOURCE_DATABASE_URL;
const targetUrl = process.env.TARGET_DATABASE_URL;
const execute = process.env.EXECUTE_DATABASE_MIGRATION === "true";

if (!sourceUrl || !targetUrl) {
  throw new Error("SOURCE_DATABASE_URL and TARGET_DATABASE_URL are required.");
}

function quoteIdentifier(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
}

async function tableNames(client: pg.Client) {
  const result = await client.query<{ table_name: string }>(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    ORDER BY table_name
  `);
  return result.rows.map((row) => row.table_name);
}

async function columns(client: pg.Client, table: string) {
  const result = await client.query<{ column_name: string; data_type: string }>(
    `SELECT column_name, data_type
     FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = $1
       AND is_generated = 'NEVER'
     ORDER BY ordinal_position`,
    [table]
  );
  return result.rows;
}

async function orderedTables(client: pg.Client, tables: string[]) {
  const result = await client.query<{ child: string; parent: string }>(`
    SELECT child.relname AS child, parent.relname AS parent
    FROM pg_constraint constraint_row
    JOIN pg_class child ON child.oid = constraint_row.conrelid
    JOIN pg_class parent ON parent.oid = constraint_row.confrelid
    JOIN pg_namespace namespace_row ON namespace_row.oid = child.relnamespace
    WHERE constraint_row.contype = 'f'
      AND namespace_row.nspname = 'public'
  `);
  const remaining = new Set(tables);
  const ordered: string[] = [];
  while (remaining.size) {
    const ready = [...remaining].filter((table) =>
      result.rows.every((edge) =>
        edge.child !== table || edge.parent === table || !remaining.has(edge.parent)
      )
    );
    if (!ready.length) {
      throw new Error(`Foreign-key cycle prevents safe generic import: ${[...remaining].join(", ")}`);
    }
    ready.sort();
    for (const table of ready) {
      ordered.push(table);
      remaining.delete(table);
    }
  }
  return ordered;
}

async function rowCounts(client: pg.Client, tables: string[]) {
  const counts: Record<string, number> = {};
  for (const table of tables) {
    const result = await client.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM ${quoteIdentifier(table)}`
    );
    counts[table] = Number(result.rows[0]?.count ?? 0);
  }
  return counts;
}

async function copyTable(source: pg.Client, target: pg.Client, table: string) {
  const sourceColumns = await columns(source, table);
  const targetColumnRows = await columns(target, table);
  const targetColumns = new Map(targetColumnRows.map((column) => [column.column_name, column]));
  const sharedColumns = sourceColumns
    .map((column) => column.column_name)
    .filter((column) => targetColumns.has(column));
  if (!sharedColumns.length) throw new Error(`No shared columns found for ${table}.`);

  const sourceCountResult = await source.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM ${quoteIdentifier(table)}`
  );
  const total = Number(sourceCountResult.rows[0]?.count ?? 0);
  const batchSize = Math.max(1, Math.min(250, Math.floor(60_000 / sharedColumns.length)));
  let copied = 0;

  while (copied < total) {
    const rows = await source.query<Record<string, unknown>>(
      `SELECT ${sharedColumns.map(quoteIdentifier).join(", ")}
       FROM ${quoteIdentifier(table)}
       ORDER BY ctid
       LIMIT $1 OFFSET $2`,
      [batchSize, copied]
    );
    if (!rows.rows.length) break;
    const values = rows.rows.flatMap((row) => sharedColumns.map((column) => {
      const value = row[column];
      const dataType = targetColumns.get(column)?.data_type;
      return value !== null && value !== undefined && (dataType === "json" || dataType === "jsonb")
        ? JSON.stringify(value)
        : value;
    }));
    const placeholders = rows.rows.map((_, rowIndex) =>
      `(${sharedColumns.map((__, columnIndex) =>
        `$${rowIndex * sharedColumns.length + columnIndex + 1}`
      ).join(", ")})`
    );
    await target.query(
      `INSERT INTO ${quoteIdentifier(table)}
       (${sharedColumns.map(quoteIdentifier).join(", ")})
       VALUES ${placeholders.join(", ")}`,
      values
    );
    copied += rows.rows.length;
  }

  if (copied !== total) {
    throw new Error(`Copied ${copied} of ${total} rows for ${table}.`);
  }
  return copied;
}

async function resetSequences(client: pg.Client) {
  const result = await client.query<{ table_name: string; column_name: string; sequence_name: string }>(`
    SELECT
      table_name,
      column_name,
      pg_get_serial_sequence(format('%I.%I', table_schema, table_name), column_name) AS sequence_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND pg_get_serial_sequence(format('%I.%I', table_schema, table_name), column_name) IS NOT NULL
  `);
  for (const row of result.rows) {
    await client.query(
      `SELECT setval(
        $1,
        GREATEST(COALESCE((SELECT MAX(${quoteIdentifier(row.column_name)}) FROM ${quoteIdentifier(row.table_name)}), 1), 1),
        EXISTS(SELECT 1 FROM ${quoteIdentifier(row.table_name)})
      )`,
      [row.sequence_name]
    );
  }
}

const source = new Client({ connectionString: sourceUrl, ssl: { rejectUnauthorized: false } });
const target = new Client({ connectionString: targetUrl, ssl: { rejectUnauthorized: false } });

await Promise.all([source.connect(), target.connect()]);
try {
  const [sourceTables, targetTables] = await Promise.all([tableNames(source), tableNames(target)]);
  const sourceDataTables = sourceTables.filter((table) => table !== "_prisma_migrations");
  const targetDataTables = targetTables.filter((table) => table !== "_prisma_migrations");
  const sourceOnly = sourceDataTables.filter((table) => !targetDataTables.includes(table));
  const targetOnly = targetDataTables.filter((table) => !sourceDataTables.includes(table));
  const shared = sourceDataTables.filter((table) => targetDataTables.includes(table));
  const sourceCounts = await rowCounts(source, shared);

  console.log(JSON.stringify({
    mode: execute ? "execute" : "inventory",
    sourceTableCount: sourceDataTables.length,
    targetTableCount: targetDataTables.length,
    sharedTableCount: shared.length,
    sourceOnly,
    targetOnly,
    sourceTotalRows: Object.values(sourceCounts).reduce((sum, count) => sum + count, 0),
    nonEmptySourceTables: Object.entries(sourceCounts)
      .filter(([, count]) => count > 0)
      .map(([table, count]) => ({ table, count }))
  }, null, 2));

  if (sourceOnly.length || targetOnly.length) {
    throw new Error("Source and target table inventories differ; migration stopped.");
  }
  if (!execute) process.exitCode = 0;
  else {
    const ordered = await orderedTables(target, shared);
    await target.query("BEGIN");
    try {
      if (ordered.length) {
        await target.query(`TRUNCATE TABLE ${ordered.map(quoteIdentifier).join(", ")} CASCADE`);
      }
      for (const table of ordered) {
        const count = await copyTable(source, target, table);
        console.log(`Copied ${table}: ${count}`);
      }
      await resetSequences(target);
      const targetCounts = await rowCounts(target, shared);
      const mismatches = shared
        .filter((table) => sourceCounts[table] !== targetCounts[table])
        .map((table) => ({ table, source: sourceCounts[table], target: targetCounts[table] }));
      if (mismatches.length) {
        throw new Error(`Row-count verification failed: ${JSON.stringify(mismatches)}`);
      }
      await target.query("COMMIT");
      console.log(JSON.stringify({
        verified: true,
        tableCount: shared.length,
        totalRows: Object.values(targetCounts).reduce((sum, count) => sum + count, 0)
      }, null, 2));
    } catch (error) {
      await target.query("ROLLBACK");
      throw error;
    }
  }
} finally {
  await Promise.allSettled([source.end(), target.end()]);
}
