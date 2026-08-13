import { getLearningConfig } from "../config/learningConfig.js";
import { strategyLearningService } from "../services/learning/strategyLearningService.js";
import { logger } from "../utils/logger.js";
import { runtimeSafetyService } from "../services/runtimeSafetyService.js";

export function startStrategyLearningWorker(intervalMinutes = getLearningConfig().strategyLearningIntervalMinutes) {
  const config = getLearningConfig();
  if (!config.enabled) {
    logger.info("Strategy learning worker is disabled.");
    return;
  }
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      await runtimeSafetyService.heartbeat("strategy-learning", "RUNNING");
      await strategyLearningService.run();
      await runtimeSafetyService.heartbeat("strategy-learning", "OK");
    } catch (error) {
      await runtimeSafetyService.heartbeat("strategy-learning", "ERROR", {
        error: error instanceof Error ? error.message : "Unknown error"
      }).catch(() => undefined);
      logger.warn("[LEARNING_WORKER_ERROR]", { error: error instanceof Error ? error.message : "Unknown learning worker error" });
    } finally {
      running = false;
    }
  };
  void run();
  setInterval(() => void run(), Math.max(1, intervalMinutes) * 60_000);
}
