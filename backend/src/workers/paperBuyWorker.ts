import { getPaperTradingConfig } from "../config/paperTradingConfig.js";
import { paperTradingService } from "../services/paperTrading/paperTradingService.js";
import { assertPaperTradingOnly } from "../services/paperTrading/paperTradingGuard.js";
import { logger } from "../utils/logger.js";
import { runtimeSafetyService } from "../services/runtimeSafetyService.js";

let interval: NodeJS.Timeout | null = null;
let running = false;

export function startPaperBuyWorker(intervalSeconds = 10) {
  if (interval) return interval;
  const config = getPaperTradingConfig();
  if (!config.enabled || !config.autoBuyEnabled) {
    logger.info("Paper buy worker is disabled. Set ENABLE_PAPER_TRADING=true and ENABLE_PAPER_AUTO_BUY=true to enable.");
    return null;
  }
  assertPaperTradingOnly();
  logger.info("[PAPER_TRADING_STARTED]", { worker: "paperBuyWorker", intervalSeconds });
  interval = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await runtimeSafetyService.heartbeat("paper-buy", "RUNNING");
      await paperTradingService.processPendingBuySignals(25);
      await runtimeSafetyService.heartbeat("paper-buy", "OK");
    } catch (error) {
      await runtimeSafetyService.heartbeat("paper-buy", "ERROR", {
        error: error instanceof Error ? error.message : "Unknown error"
      }).catch(() => undefined);
      logger.warn("[PAPER_BUY_REJECTED]", { error: error instanceof Error ? error.message : "Unknown paper buy worker error" });
    } finally {
      running = false;
    }
  }, Math.max(5, intervalSeconds) * 1000);
  return interval;
}
