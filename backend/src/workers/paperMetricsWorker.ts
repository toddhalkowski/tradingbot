import { getPaperTradingConfig } from "../config/paperTradingConfig.js";
import { paperTradeMetricsService } from "../services/paperTrading/paperTradeMetricsService.js";
import { logger } from "../utils/logger.js";

let interval: NodeJS.Timeout | null = null;

export function startPaperMetricsWorker(intervalMinutes = 5) {
  if (interval) return interval;
  const config = getPaperTradingConfig();
  if (!config.enabled) return null;
  interval = setInterval(async () => {
    try {
      await paperTradeMetricsService.refreshToday();
      logger.info("[PAPER_PNL_UPDATED]");
    } catch (error) {
      logger.warn("[PAPER_POSITION_ERROR]", { worker: "paperMetricsWorker", error: error instanceof Error ? error.message : "Unknown metrics error" });
    }
  }, Math.max(1, intervalMinutes) * 60_000);
  return interval;
}
