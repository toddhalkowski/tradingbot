import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { assertNoRealExecutionAttempt } from "../src/services/paperTrading/paperTradingGuard.js";

async function files(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const result: string[] = [];
  for (const entry of entries) {
    if (entry.name === "node_modules" || entry.name === "dist") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) result.push(...await files(full));
    if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) result.push(full);
  }
  return result;
}

assertNoRealExecutionAttempt("paper_mode_check");
const sourceFiles = await files(new URL("../src", import.meta.url).pathname);
const forbidden = ["sendTransaction", "signTransaction", "VersionedTransaction", "Jupiter", "jup.ag"];
const hits: string[] = [];
for (const file of sourceFiles) {
  if (file.includes("paperTradingGuard")) continue;
  const text = await readFile(file, "utf8");
  for (const term of forbidden) {
    if (text.includes(term)) hits.push(`${file}: ${term}`);
  }
}
if (hits.length) throw new Error(`Potential real execution references found:\n${hits.join("\n")}`);
console.log("✅ No real trade execution, signing, Jupiter, or transaction submission calls found in src");
