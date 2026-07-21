import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(__dirname, "..");
const projectRoot = path.resolve(backendRoot, "..");

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};

  const entries = {};
  const content = fs.readFileSync(filePath, "utf8");

  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const index = trimmed.indexOf("=");
    if (index === -1) continue;

    const key = trimmed.slice(0, index).trim();
    const value = trimmed.slice(index + 1).trim().replace(/^['"]|['"]$/g, "");
    entries[key] = value;
  }

  return entries;
}

const rootEnv = loadEnvFile(path.join(projectRoot, ".env.local"));
const backendEnv = loadEnvFile(path.join(backendRoot, ".env.local"));
const backendDotEnv = loadEnvFile(path.join(backendRoot, ".env"));

const env = {
  ...process.env,
  ...backendDotEnv,
  ...backendEnv,
  ...rootEnv
};

const prismaCli = path.join(backendRoot, "node_modules", "prisma", "build", "index.js");
const result = spawnSync(process.execPath, [prismaCli, ...process.argv.slice(2)], {
  cwd: backendRoot,
  env,
  stdio: "inherit"
});

process.exit(result.status ?? 1);
