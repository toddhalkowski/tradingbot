import { calculateWindowMetric } from "./strategyPerformanceService.js";
import type { LearningWindowMetric, TradeOutcomeAnalysis } from "./types.js";

export type WalkForwardEvaluation = {
  status: "insufficient_data" | "passed" | "warning";
  training: LearningWindowMetric;
  validation: LearningWindowMetric;
  sampleSize: number;
  validationSampleSize: number;
  notes: string[];
  folds: Array<{
    trainingStart: string | null;
    trainingEnd: string | null;
    validationStart: string | null;
    validationEnd: string | null;
    training: LearningWindowMetric;
    validation: LearningWindowMetric;
  }>;
  foldSummary: {
    foldCount: number;
    positiveValidationFolds: number;
    averageValidationExpectancyPercent: number;
    worstValidationDrawdownPercent: number;
  };
};

export const walkForwardEvaluationService = {
  evaluate(outcomes: TradeOutcomeAnalysis[]): WalkForwardEvaluation {
    const sorted = [...outcomes].sort((a, b) => {
      const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return aTime - bTime || a.paperPositionId.localeCompare(b.paperPositionId);
    });
    const validationSampleSize = Math.max(1, Math.ceil(sorted.length * 0.3));
    const trainingOutcomes = sorted.slice(0, Math.max(0, sorted.length - validationSampleSize));
    const validationOutcomes = sorted.slice(-validationSampleSize);
    const training = calculateWindowMetric("walk_forward_training", trainingOutcomes);
    const validation = calculateWindowMetric("walk_forward_validation", validationOutcomes);
    const notes: string[] = [];
    const minimumTraining = 30;
    const foldSize = 10;
    const folds: WalkForwardEvaluation["folds"] = [];
    for (let validationStart = minimumTraining; validationStart < sorted.length; validationStart += foldSize) {
      const foldTraining = sorted.slice(0, validationStart);
      const foldValidation = sorted.slice(validationStart, Math.min(sorted.length, validationStart + foldSize));
      if (foldValidation.length < 5) continue;
      folds.push({
        trainingStart: foldTraining[0]?.createdAt ?? null,
        trainingEnd: foldTraining.at(-1)?.createdAt ?? null,
        validationStart: foldValidation[0]?.createdAt ?? null,
        validationEnd: foldValidation.at(-1)?.createdAt ?? null,
        training: calculateWindowMetric(`rolling_train_${validationStart}`, foldTraining),
        validation: calculateWindowMetric(`rolling_validation_${validationStart}`, foldValidation)
      });
    }
    const foldSummary = {
      foldCount: folds.length,
      positiveValidationFolds: folds.filter((fold) => fold.validation.expectancyPercent > 0).length,
      averageValidationExpectancyPercent: folds.length
        ? folds.reduce((sum, fold) => sum + fold.validation.expectancyPercent, 0) / folds.length : 0,
      worstValidationDrawdownPercent: folds.length
        ? Math.min(...folds.map((fold) => fold.validation.averageMaxDrawdownPercent)) : 0
    };

    if (sorted.length < 20) {
      notes.push("Not enough completed paper trades for a reliable walk-forward check.");
      return {
        status: "insufficient_data",
        training,
        validation,
        sampleSize: sorted.length,
        validationSampleSize: validationOutcomes.length,
        notes,
        folds,
        foldSummary
      };
    }

    if (validation.tradeCount < 5) notes.push("Validation window is small; treat results as directional.");
    if (validation.expectancyPercent < training.expectancyPercent * 0.5) {
      notes.push("Recent validation expectancy is materially weaker than training results.");
    }
    if (validation.stopLossRate > training.stopLossRate + 20) {
      notes.push("Recent stop-loss rate is materially higher than the training window.");
    }
    if (folds.length < 3) notes.push("Fewer than three rolling-origin folds are available.");
    if (folds.length >= 3 && foldSummary.positiveValidationFolds / folds.length < 0.6) {
      notes.push("Fewer than 60% of rolling validation folds have positive expectancy.");
    }

    return {
      status: notes.length ? "warning" : "passed",
      training,
      validation,
      sampleSize: sorted.length,
      validationSampleSize: validationOutcomes.length,
      notes,
      folds,
      foldSummary
    };
  }
};
