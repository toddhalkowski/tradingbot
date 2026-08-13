import { env } from "../config/env.js";
import { xNarrativeScannerService } from "../services/x/xNarrativeScannerService.js";
import { xProfileReputationService } from "../services/x/xProfileReputationService.js";
import { xEvidenceExperimentService } from "../services/x/xEvidenceExperimentService.js";
import { xExactAccountScannerService } from "../services/x/xExactAccountScannerService.js";
import { logger } from "../utils/logger.js";

export function startXNarrativeWorker() {
  if (!env.xApiEnabled || !env.xApiBearerToken) {
    logger.info("X narrative scanner is disabled or not configured.");
    return;
  }
  let running = false;
  let profileEvaluationRunning = false;
  let exactAccountScanRunning = false;
  const evaluateProfiles = async () => {
    if (profileEvaluationRunning) return;
    profileEvaluationRunning = true;
    try {
      await xProfileReputationService.evaluatePendingCalls();
      await xEvidenceExperimentService.sync();
    } catch (error) {
      logger.warn("[X_PROFILE_EVALUATION_FAILED]", {
        error: error instanceof Error ? error.message : "Unknown X profile evaluation error"
      });
    } finally {
      profileEvaluationRunning = false;
    }
  };
  const scanExactAccounts = async () => {
    if (exactAccountScanRunning) return;
    exactAccountScanRunning = true;
    try {
      await xExactAccountScannerService.run();
    } catch (error) {
      logger.warn("[X_EXACT_ACCOUNT_WORKER_FAILED]", {
        error: error instanceof Error ? error.message : "Unknown exact-account worker error"
      });
    } finally {
      exactAccountScanRunning = false;
    }
  };
  const run = async () => {
    if (running) return;
    running = true;
    try {
      await xNarrativeScannerService.run();
      await evaluateProfiles();
    } catch (error) {
      logger.warn("[X_NARRATIVE_WORKER_FAILED]", {
        error: error instanceof Error ? error.message : "Unknown X narrative worker error"
      });
    } finally {
      running = false;
    }
  };
  void run();
  void scanExactAccounts();
  // Check eligibility frequently so a Railway restart during the cooldown does
  // not reset the full scan timer. The scanner's persisted minimum-gap guard is
  // still the authority that permits at most one paid scan every 12 hours.
  const eligibilityCheckIntervalMs = Math.min(
    Math.max(1, env.xNarrativeScanIntervalHours) * 3_600_000,
    15 * 60_000
  );
  setInterval(() => void run(), eligibilityCheckIntervalMs);
  // The scanner itself enforces the persisted cost-safe interval. Frequent
  // eligibility checks make the schedule restart-safe without extra X reads.
  setInterval(() => void scanExactAccounts(), 15 * 60_000);
  // Target-aware evaluation only fetches DEX data for calls whose 5m, 15m, 1h,
  // 6h or 24h horizon is due. A one-minute scheduler prevents the short
  // horizons from falling between ten-minute worker ticks without adding any
  // X post reads.
  setInterval(() => void evaluateProfiles(), 60_000);
}
