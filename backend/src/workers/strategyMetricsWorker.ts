import { strategyLearningService } from "../services/learning/strategyLearningService.js";

export async function runStrategyMetricsWorkerOnce() {
  return strategyLearningService.performance();
}
