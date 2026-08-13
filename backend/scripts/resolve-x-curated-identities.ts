import { prisma } from "../src/db/client.js";
import { xCuratedIdentityService } from "../src/services/x/xCuratedIdentityService.js";

try {
  const result = await xCuratedIdentityService.resolveDue();
  const status = await xCuratedIdentityService.status();
  console.log(JSON.stringify({ result, status }, null, 2));
} finally {
  await prisma.$disconnect();
}
