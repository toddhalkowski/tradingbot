import { env } from "../config/env.js";
import { buyStrategyService } from "../services/buyStrategy/buyStrategyService.js";
import { logger } from "../utils/logger.js";

export function startBuyStrategyWorker(intervalSeconds = env.buyStrategyIntervalSeconds) {
  let running = false;

  const tick = async () => {
    if (running || !env.enableBuyStrategy) return;
    running = true;
    try {
      await buyStrategyService.runCurrentCandidates();
    } catch (error) {
      logger.error("[BUY_STRATEGY_WORKER_ERROR]", {
        error: error instanceof Error ? error.message : "Unknown buy strategy worker error"
      });
    } finally {
      running = false;
    }
  };

  const timer = setInterval(() => {
    void tick();
  }, Math.max(5, intervalSeconds) * 1000);

  void tick();

  return {
    stop() {
      clearInterval(timer);
    }
  };
}
