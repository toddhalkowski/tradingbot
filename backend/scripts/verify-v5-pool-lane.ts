import { prisma } from "../src/db/client.js";
import { candidatePoolService } from "../src/services/candidatePoolService.js";

console.log(JSON.stringify(await candidatePoolService.composition(), null, 2));
await prisma.$disconnect();
