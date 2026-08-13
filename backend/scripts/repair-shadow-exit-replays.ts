import { prisma } from "../src/db/client.js";
import { strategyConfigVersionRepository } from "../src/db/repositories/strategyConfigVersionRepository.js";
import { shadowExitEvaluationService } from "../src/services/learning/shadowExitEvaluationService.js";

const active = await strategyConfigVersionRepository.ensureActiveDefault();
const result = await shadowExitEvaluationService.repairMissingReplays(active.id, 1_000);

console.log(JSON.stringify({
  strategyConfigVersionId: active.id,
  strategyVersion: active.version,
  strategyName: active.name,
  ...result
}, null, 2));

await prisma.$disconnect();

if (result.failures.length > 0) process.exitCode = 1;
