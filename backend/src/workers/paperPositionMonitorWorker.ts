import { getPaperTradingConfig } from "../config/paperTradingConfig.js";
import { paperPositionMonitorService } from "../services/paperTrading/paperPositionMonitorService.js";
import { assertPaperTradingOnly } from "../services/paperTrading/paperTradingGuard.js";
import { logger } from "../utils/logger.js";
import { runtimeSafetyService } from "../services/runtimeSafetyService.js";

let interval: NodeJS.Timeout | null = null;
let running = false;

export function startPaperPositionMonitorWorker(intervalSeconds = 15) {
  if (interval) return interval;
  const config = getPaperTradingConfig();
  if (!config.enabled || !config.autoSellEnabled) {
    logger.info("Paper position monitor worker is disabled. Set ENABLE_PAPER_TRADING=true and ENABLE_PAPER_AUTO_SELL=true to enable.");
    return null;
  }
  assertPaperTradingOnly();
  logger.info("[PAPER_TRADING_STARTED]", { worker: "paperPositionMonitorWorker", intervalSeconds });
  interval = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await runtimeSafetyService.heartbeat("paper-position-monitor", "RUNNING");
      await paperPositionMonitorService.checkOpenPositions(50);
      await runtimeSafetyService.heartbeat("paper-position-monitor", "OK");
    } catch (error) {
      await runtimeSafetyService.heartbeat("paper-position-monitor", "ERROR", {
        error: error instanceof Error ? error.message : "Unknown error"
      }).catch(() => undefined);
      logger.warn("[PAPER_POSITION_ERROR]", { error: error instanceof Error ? error.message : "Unknown paper monitor worker error" });
    } finally {
      running = false;
    }
  }, Math.max(5, intervalSeconds) * 1000);
  return interval;
}
