import { prisma } from "../src/db/client.js";
import { sellSignalService } from "../src/services/sellSignalService.js";

async function main() {
  const telemetry = await sellSignalService.telemetry();
  console.log(JSON.stringify(telemetry, null, 2));

  const required = ["openPositionCount", "totalSignals", "sellFullCount", "sellPartialCount", "averageConfidence"];
  for (const key of required) {
    if (!(key in telemetry)) {
      throw new Error(`Missing telemetry field: ${key}`);
    }
  }

  console.log("✅ Sell signal telemetry shape is valid");
  await prisma.$disconnect();
}

void main();
