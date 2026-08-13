import { prisma } from "../src/db/client.js";
import { xNarrativeScannerService } from "../src/services/x/xNarrativeScannerService.js";

const status = await xNarrativeScannerService.status();
console.log(JSON.stringify({
  configured: status.configured,
  enabled: status.enabled,
  scanIntervalHours: status.scanIntervalHours,
  postsPerScan: status.postsPerScan,
  countsPerScan: status.countsPerScan,
  usage: status.usage,
  workerHealth: status.workerHealth,
  funnel: status.funnel,
  evidenceHealth: status.evidenceHealth,
  candidatePolicy: status.candidatePolicy,
  watchlist: status.watchlist
}, null, 2));
await prisma.$disconnect();
