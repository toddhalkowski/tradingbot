import { operationalDataRetentionService } from "../services/operationalDataRetentionService.js";
import { logger } from "../utils/logger.js";

const ONE_HOUR_MS = 60 * 60 * 1_000;

let retentionInterval: NodeJS.Timeout | undefined;
let retentionRunning = false;

async function runRetention() {
  if (retentionRunning) return;
  retentionRunning = true;
  try {
    const deleted = await operationalDataRetentionService.prune();
    logger.info("[OPERATIONAL_DATA_RETENTION]", { deleted });
  } catch (error) {
    logger.warn("[OPERATIONAL_DATA_RETENTION_FAILED]", {
      error: error instanceof Error ? error.message : "Unknown retention error"
    });
  } finally {
    retentionRunning = false;
  }
}

export function startOperationalDataRetentionJob() {
  if (retentionInterval) return;
  void runRetention();
  retentionInterval = setInterval(() => void runRetention(), ONE_HOUR_MS);
}

export function stopOperationalDataRetentionJob() {
  if (!retentionInterval) return;
  clearInterval(retentionInterval);
  retentionInterval = undefined;
}
