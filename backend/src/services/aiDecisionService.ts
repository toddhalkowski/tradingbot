import { mockRepository } from "./mockRepository.js";

export const aiDecisionService = {
  getAiDecisions: () => mockRepository.aiDecisions()
};
