import { strategyConfigVersionRepository } from "../../db/repositories/strategyConfigVersionRepository.js";
import { strategyImprovementSuggestionRepository } from "../../db/repositories/strategyImprovementSuggestionRepository.js";
import { strategyPromotionGuard } from "./strategyPromotionGuard.js";

export const strategyConfigVersionService = {
  async active() {
    return strategyConfigVersionRepository.ensureActiveDefault();
  },

  async list() {
    await strategyConfigVersionRepository.ensureActiveDefault();
    return strategyConfigVersionRepository.list(50);
  },

  async approveSuggestion(id: string, confirm: string) {
    if (confirm !== "APPROVE_STRATEGY_CONFIG_CHANGE") {
      throw new Error("Confirmation text is required to approve strategy config changes.");
    }
    const suggestion = await strategyImprovementSuggestionRepository.find(id);
    if (!suggestion) throw new Error("Suggestion not found.");
    const guard = strategyPromotionGuard.validateSuggestion({
      parameterName: suggestion.parameterName,
      currentValue: suggestion.currentValue,
      suggestedValue: suggestion.suggestedValue,
      sampleSize: suggestion.sampleSize,
      confidenceScore: suggestion.confidenceScore,
      isPromotion: true,
      isManualApproval: true
    });
    if (!guard.allowed) {
      return strategyImprovementSuggestionRepository.updateStatus(id, "READY_FOR_REVIEW", `Promotion blocked: ${guard.failures.join(" ")}`);
    }
    return strategyImprovementSuggestionRepository.updateStatus(id, "APPROVED", "Manually approved for future activation.");
  },

  async rejectSuggestion(id: string, notes?: string | null) {
    return strategyImprovementSuggestionRepository.updateStatus(id, "REJECTED", notes ?? "Rejected by operator.");
  },

  async activate(id: string, confirm: string) {
    if (confirm !== "ACTIVATE_PAPER_STRATEGY_CONFIG") {
      throw new Error("Confirmation text is required to activate a paper strategy config.");
    }
    const config = await strategyConfigVersionRepository.getById(id);
    if (!config) throw new Error("Strategy config version not found.");
    if (!["APPROVED", "READY_FOR_REVIEW", "SHADOW_TESTING"].includes(config.status)) {
      throw new Error("Only reviewed paper strategy configs can be activated.");
    }
    return strategyConfigVersionRepository.activate(id);
  },

  async rollback(id: string, confirm: string) {
    if (confirm !== "ROLLBACK_PAPER_STRATEGY_CONFIG") {
      throw new Error("Confirmation text is required to rollback a paper strategy config.");
    }
    return strategyConfigVersionRepository.activate(id);
  }
};
