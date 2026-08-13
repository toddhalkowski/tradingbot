import { sellSignalService } from "../services/sellSignalService.js";
import { logger } from "../utils/logger.js";
import { runtimeSafetyService } from "../services/runtimeSafetyService.js";

export function startSellSignalEvaluatorWorker(intervalMs = 30_000) {
  let running = false;

  const tick = async () => {
    if (running) return;
    running = true;
    await runtimeSafetyService.heartbeat("sell-signal", "RUNNING").catch(() => undefined);
    try {
      const result = await sellSignalService.evaluateAndPersistOpenPositions(100);
      await runtimeSafetyService.heartbeat("sell-signal", "OK", {
        evaluated: Array.isArray(result) ? result.length : undefined
      }).catch(() => undefined);
    } catch (error) {
      await runtimeSafetyService.heartbeat("sell-signal", "ERROR", {
        error: error instanceof Error ? error.message : String(error)
      }).catch(() => undefined);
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
