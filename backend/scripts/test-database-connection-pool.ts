import assert from "node:assert/strict";
import { boundedDatabaseUrl } from "../src/db/databaseUrl.js";

const ordinary = new URL(boundedDatabaseUrl("postgresql://user:secret@localhost:5432/db")!);
assert.equal(ordinary.searchParams.get("connection_limit"), "10");
assert.equal(ordinary.searchParams.get("pool_timeout"), "20");

const oversized = new URL(boundedDatabaseUrl(
  "postgresql://user:secret@localhost:5432/db?sslmode=require&connection_limit=61",
  { connectionLimit: 10, poolTimeoutSeconds: 20 }
)!);
assert.equal(oversized.searchParams.get("connection_limit"), "10");
assert.equal(oversized.searchParams.get("sslmode"), "require");

const alreadyConservative = new URL(boundedDatabaseUrl(
  "postgresql://user:secret@localhost:5432/db?connection_limit=5&pool_timeout=12",
  { connectionLimit: 10, poolTimeoutSeconds: 20 }
)!);
assert.equal(alreadyConservative.searchParams.get("connection_limit"), "5");
assert.equal(alreadyConservative.searchParams.get("pool_timeout"), "12");

assert.equal(boundedDatabaseUrl(undefined), undefined);
assert.equal(boundedDatabaseUrl("not a database URL"), "not a database URL");
console.log("Database connection pool tests passed.");
