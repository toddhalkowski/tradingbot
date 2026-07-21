import { databaseService } from "../src/services/databaseService.js";

const result = await databaseService.verifyConnection();

if (result.ok) {
  console.log("✅ Connected to PostgreSQL");
  process.exit(0);
}

console.error("❌ PostgreSQL connection failed");
console.error(result.message);

if (result.code) {
  console.error(`Code: ${result.code}`);
}

process.exit(1);
