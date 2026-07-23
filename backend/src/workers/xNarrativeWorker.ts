import { env } from "../config/env.js";
import { xNarrativeScannerService } from "../services/x/xNarrativeScannerService.js";
import { xProfileReputationService } from "../services/x/xProfileReputationService.js";
import { logger } from "../utils/logger.js";

export function startXNarrativeWorker() {
  if (!env.xApiEnabled || !env.xApiBearerToken) {
    logger.info("X narrative scanner is disabled or not configured.");
    return;
  }
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      await xNarrativeScannerService.run();
      await xProfileReputationService.evaluatePendingCalls();
    } catch (error) {
      logger.warn("[X_NARRATIVE_WORKER_FAILED]", {
        error: error instanceof Error ? error.message : "Unknown X narrative worker error"
      });
    } finally {
      running = false;
    }
  };
  void run();
  setInterval(() => void run(), Math.max(1, env.xNarrativeScanIntervalHours) * 3_600_000);
  setInterval(() => void xProfileReputationService.evaluatePendingCalls(), 60 * 60_000);
}
