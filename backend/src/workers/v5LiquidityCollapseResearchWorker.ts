import { v5LiquidityCollapseResearchService } from "../services/learning/v5LiquidityCollapseResearchService.js";
import { logger } from "../utils/logger.js";

export function startV5LiquidityCollapseResearchWorker() {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      await v5LiquidityCollapseResearchService.refresh();
    } catch (error) {
      logger.warn("[V5_LIQUIDITY_COLLAPSE_RESEARCH_FAILED]", {
        error: error instanceof Error ? error.message : "Unknown V5 liquidity research error"
      });
    } finally {
      running = false;
    }
  };
  void run();
  setInterval(() => void run(), 5 * 60_000);
}
