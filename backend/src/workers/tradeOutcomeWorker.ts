import { strategyLearningService } from "../services/learning/strategyLearningService.js";

export async function runTradeOutcomeWorkerOnce() {
  return strategyLearningService.run();
}
