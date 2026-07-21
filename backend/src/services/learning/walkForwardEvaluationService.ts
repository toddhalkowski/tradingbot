import { calculateWindowMetric } from "./strategyPerformanceService.js";
import type { LearningWindowMetric, TradeOutcomeAnalysis } from "./types.js";

export type WalkForwardEvaluation = {
  status: "insufficient_data" | "passed" | "warning";
  training: LearningWindowMetric;
  validation: LearningWindowMetric;
  sampleSize: number;
  validationSampleSize: number;
  notes: string[];
};

export const walkForwardEvaluationService = {
  evaluate(outcomes: TradeOutcomeAnalysis[]): WalkForwardEvaluation {
    const sorted = [...outcomes].sort((a, b) => a.paperPositionId.localeCompare(b.paperPositionId));
    const validationSampleSize = Math.max(1, Math.ceil(sorted.length * 0.3));
    const trainingOutcomes = sorted.slice(0, Math.max(0, sorted.length - validationSampleSize));
    const validationOutcomes = sorted.slice(-validationSampleSize);
    const training = calculateWindowMetric("walk_forward_training", trainingOutcomes);
    const validation = calculateWindowMetric("walk_forward_validation", validationOutcomes);
    const notes: string[] = [];

    if (sorted.length < 20) {
      notes.push("Not enough completed paper trades for a reliable walk-forward check.");
      return {
        status: "insufficient_data",
        training,
        validation,
        sampleSize: sorted.length,
        validationSampleSize: validationOutcomes.length,
        notes
      };
    }

    if (validation.tradeCount < 5) notes.push("Validation window is small; treat results as directional.");
    if (validation.expectancyPercent < training.expectancyPercent * 0.5) {
      notes.push("Recent validation expectancy is materially weaker than training results.");
    }
    if (validation.stopLossRate > training.stopLossRate + 20) {
      notes.push("Recent stop-loss rate is materially higher than the training window.");
    }

    return {
      status: notes.length ? "warning" : "passed",
      training,
      validation,
      sampleSize: sorted.length,
      validationSampleSize: validationOutcomes.length,
      notes
    };
  }
};
