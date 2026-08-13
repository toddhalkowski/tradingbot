import { env } from "../config/env.js";
import { executionQuoteCalibrationService } from "../services/paperTrading/executionQuoteCalibrationService.js";
import { logger } from "../utils/logger.js";

export function startExecutionQuoteCalibrationWorker() {
  if (!env.executionQuoteCalibrationEnabled) {
    logger.info("Execution quote calibration is disabled.");
    return;
  }
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      await executionQuoteCalibrationService.processNext();
    } finally {
      running = false;
    }
  };
  void run();
  setInterval(() => void run(), 5_000);
}
