import { sellSignalService } from "../services/sellSignalService.js";
import { logger } from "../utils/logger.js";

export function startSellSignalEvaluatorWorker(intervalMs = 30_000) {
  let running = false;

  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await sellSignalService.evaluateAndPersistOpenPositions(100);
    } catch (error) {
      logger.error("[SELL_SIGNAL_EVALUATOR_ERROR]", {
        error: error instanceof Error ? error.message : "Unknown sell signal evaluator error"
      });
    } finally {
      running = false;
    }
  };

  const timer = setInterval(() => {
    void tick();
  }, intervalMs);

  void tick();

  return {
    stop() {
      clearInterval(timer);
    }
  };
}
