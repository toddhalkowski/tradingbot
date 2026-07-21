import { getLearningConfig } from "../../config/learningConfig.js";

const blockedParameters = new Set([
  "ENABLE_REAL_TRADING",
  "ENABLE_REAL_AUTO_BUY",
  "ENABLE_REAL_AUTO_SELL",
  "ALLOW_LEARNING_TO_DISABLE_RISK_GATES"
]);

export const strategyPromotionGuard = {
  validateSuggestion(input: {
    parameterName: string;
    currentValue: unknown;
    suggestedValue: unknown;
    sampleSize: number;
    confidenceScore: number;
    isPromotion?: boolean;
    isManualApproval?: boolean;
  }) {
    const config = getLearningConfig();
    const failures: string[] = [];
    if (blockedParameters.has(input.parameterName)) failures.push("Learning cannot enable real trading or disable hard safety flags.");
    if (input.sampleSize < config.minTradesForAutoSuggestion) failures.push(`Needs at least ${config.minTradesForAutoSuggestion} completed paper trades.`);
    if (input.confidenceScore < config.minConfidenceForSuggestion) failures.push(`Needs confidence >= ${config.minConfidenceForSuggestion}.`);
    if (input.parameterName.toLowerCase().includes("stop") && Number(input.suggestedValue) >= 0) failures.push("Learning cannot remove or invert stop-loss protection.");
    if (input.parameterName.toLowerCase().includes("liquidity") && Number(input.suggestedValue) < 10_000) failures.push("Learning cannot lower liquidity checks below $10,000.");
    if (input.parameterName.toLowerCase().includes("position") && Number(input.suggestedValue) > config.maxPositionSizeLearnedUsd) failures.push("Learning cannot increase max paper position size above $20.");
    if (!config.allowLearningToChangePositionSize && input.parameterName.toLowerCase().includes("position")) failures.push("Position-size learning is disabled.");
    if (!config.allowLearningToDisableRiskGates && input.parameterName.toLowerCase().includes("disable")) failures.push("Learning cannot disable risk gates.");
    if (typeof input.currentValue === "number" && typeof input.suggestedValue === "number" && input.currentValue !== 0) {
      const changePct = Math.abs(((input.suggestedValue - input.currentValue) / input.currentValue) * 100);
      if (changePct > config.maxConfigChangePercent) failures.push(`Parameter change exceeds ${config.maxConfigChangePercent}%.`);
    }
    if (input.isPromotion) {
      if (config.requireManualApprovalForPromotion && !input.isManualApproval) failures.push("Manual approval is required before config activation.");
      if (input.sampleSize < config.minTradesForConfigPromotion) failures.push(`Promotion needs at least ${config.minTradesForConfigPromotion} completed paper trades.`);
      if (input.confidenceScore < config.minConfidenceForPromotion) failures.push(`Promotion needs confidence >= ${config.minConfidenceForPromotion}.`);
    }
    return { allowed: failures.length === 0, failures };
  }
};
