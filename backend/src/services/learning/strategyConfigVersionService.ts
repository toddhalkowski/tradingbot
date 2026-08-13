import { strategyConfigVersionRepository } from "../../db/repositories/strategyConfigVersionRepository.js";
import { strategyImprovementSuggestionRepository } from "../../db/repositories/strategyImprovementSuggestionRepository.js";
import { strategyPromotionGuard } from "./strategyPromotionGuard.js";
import { strategyRuntimeConfigService } from "./strategyRuntimeConfigService.js";

export function isActivatableStrategyStatus(status: string) {
  return status === "APPROVED";
}

export function isRollbackEligibleStrategy(input: { status: string; activatedAt?: Date | string | null }) {
  return ["RETIRED", "ROLLED_BACK"].includes(input.status) && Boolean(input.activatedAt);
}

export const strategyConfigVersionService = {
  ensureCurrentRelease() {
    return strategyConfigVersionRepository.ensureActiveRelease({
      releaseKey: "clean-telemetry-cohort-v3-2026-07-27",
      name: "Clean Telemetry Cohort v3",
      description: "Paper-only cohort requiring complete entry context, four market observations, full execution telemetry, regimes, and replayable position timelines.",
      createdReason: "Operator-approved clean cohort boundary; v2 remains an immutable historical baseline."
    });
  },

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
    if (suggestion.status !== "READY_FOR_REVIEW") {
      throw new Error("Only a statistically validated suggestion marked READY_FOR_REVIEW can be approved.");
    }
    if (!suggestion.suggestedConfigVersionId) {
      throw new Error("The suggestion has no completed shadow configuration to approve.");
    }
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
    await strategyConfigVersionRepository.markStatus(
      suggestion.suggestedConfigVersionId,
      "APPROVED",
      `Approved manually from validated suggestion ${suggestion.id}.`
    );
    return strategyImprovementSuggestionRepository.updateStatus(id, "APPROVED", "Validated shadow configuration manually approved for future activation.");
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
    if (!isActivatableStrategyStatus(config.status)) {
      throw new Error("Only an explicitly APPROVED paper strategy configuration can be activated.");
    }
    const activated = await strategyConfigVersionRepository.activate(id);
    strategyRuntimeConfigService.invalidate();
    return activated;
  },

  async rollback(id: string, confirm: string) {
    if (confirm !== "ROLLBACK_PAPER_STRATEGY_CONFIG") {
      throw new Error("Confirmation text is required to rollback a paper strategy config.");
    }
    const config = await strategyConfigVersionRepository.getById(id);
    if (!config) throw new Error("Strategy config version not found.");
    if (!isRollbackEligibleStrategy(config)) {
      throw new Error("Rollback is restricted to a strategy version that was previously active.");
    }
    const activated = await strategyConfigVersionRepository.activate(id);
    strategyRuntimeConfigService.invalidate();
    return activated;
  }
};
