import { prisma } from "../src/db/client.js";
import { xProfileReputationService } from "../src/services/x/xProfileReputationService.js";

const result = await xProfileReputationService.repairHistoricalFromPersistedTimelines();
console.log(JSON.stringify(result, null, 2));
await prisma.$disconnect();
