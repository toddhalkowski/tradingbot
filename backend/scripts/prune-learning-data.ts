import { prisma } from "../src/db/client.js";
import { learningDataRetentionService } from "../src/services/learningDataRetentionService.js";

const apply = process.argv.includes("--apply");
const result = apply
  ? await learningDataRetentionService.prune()
  : { dryRun: true, preview: await learningDataRetentionService.preview() };

console.log(JSON.stringify(result, null, 2));
await prisma.$disconnect();
