import { entryRiskModelRepository } from "../../db/repositories/entryRiskModelRepository.js";
import { trainMultiTargetEntryModels } from "./multiTargetEntryModelService.js";

const FEATURE_NAMES = [
  "buyScore",
  "liquidityToMarketCapRatio",
  "volumeToLiquidityRatio5m",
  "buyPressure5m",
  "priceChange5m",
  "priceChange1h",
  "pairAgeLogMinutes",
  "rollingPriceTrendPercent",
  "rollingVolumeAcceleration",
  "contextualConfidencePercent",
  "smartWalletBuys30m",
  "validatedHolderConcentrationChange",
  "holderConcentrationChangeMissing",
  "actualParticipantsMissing",
  "volumeAccelerationMissing",
  "pairAgeMissing"
] as const;

export const ENTRY_RISK_FEATURE_SCHEMA_VERSION = "entry-risk-features-v3-validated-onchain";

type Example = {
  paperPositionId: string;
  at: Date;
  x: number[];
  y: number;
};

function n(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function sigmoid(value: number) {
  return 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, value))));
}

function logit(probability: number) {
  const p = Math.max(0.001, Math.min(0.999, probability));
  return Math.log(p / (1 - p));
}

function features(raw: Record<string, unknown>) {
  const missing = (value: unknown) => value === null || value === undefined || value === "";
  return [
    n(raw.buyScore),
    n(raw.liquidityToMarketCapRatio),
    n(raw.volumeToLiquidityRatio5m),
    n(raw.buyPressure5m),
    n(raw.priceChange5m),
    n(raw.priceChange1h),
    Math.log1p(Math.max(0, n(raw.pairAgeMinutes))),
    n(raw.rollingPriceTrendPercent),
    n(raw.rollingVolumeAcceleration),
    n(raw.contextualConfidencePercent),
    n(raw.smartWalletBuys30m),
    n(raw.validatedHolderConcentrationChange),
    missing(raw.validatedHolderConcentrationChange) ? 1 : 0,
    missing(raw.actualUniqueParticipants5m) ? 1 : 0,
    missing(raw.rollingVolumeAcceleration) ? 1 : 0,
    missing(raw.pairAgeMinutes) ? 1 : 0
  ];
}

function standardizer(rows: Example[]) {
  const means = FEATURE_NAMES.map((_, index) => rows.reduce((sum, row) => sum + (row.x[index] ?? 0), 0) / Math.max(rows.length, 1));
  const scales = FEATURE_NAMES.map((_, index) => {
    const variance = rows.reduce((sum, row) => sum + ((row.x[index] ?? 0) - means[index]) ** 2, 0) / Math.max(rows.length, 1);
    return Math.sqrt(variance) || 1;
  });
  return { means, scales };
}

function standardized(x: number[], means: number[], scales: number[]) {
  return FEATURE_NAMES.map((_, index) => ((x[index] ?? 0) - means[index]) / scales[index]);
}

function trainLogistic(rows: Example[], means: number[], scales: number[]) {
  const weights = Array(FEATURE_NAMES.length).fill(0) as number[];
  let intercept = 0;
  for (let iteration = 0; iteration < 800; iteration += 1) {
    const gradient = Array(weights.length).fill(0) as number[];
    let interceptGradient = 0;
    for (const row of rows) {
      const z = standardized(row.x, means, scales);
      const prediction = sigmoid(intercept + weights.reduce((sum, weight, index) => sum + weight * z[index], 0));
      const error = prediction - row.y;
      interceptGradient += error;
      for (let index = 0; index < weights.length; index += 1) gradient[index] += error * z[index];
    }
    const rate = 0.08 / Math.max(rows.length, 1);
    intercept -= rate * interceptGradient;
    for (let index = 0; index < weights.length; index += 1) {
      weights[index] -= rate * (gradient[index] + 0.8 * weights[index]);
    }
  }
  return { weights, intercept };
}

function fitPlatt(probabilities: number[], labels: number[]) {
  let slope = 1;
  let intercept = 0;
  for (let iteration = 0; iteration < 500; iteration += 1) {
    let slopeGradient = 0;
    let interceptGradient = 0;
    probabilities.forEach((probability, index) => {
      const raw = logit(probability);
      const error = sigmoid(slope * raw + intercept) - labels[index];
      slopeGradient += error * raw;
      interceptGradient += error;
    });
    const rate = 0.05 / Math.max(probabilities.length, 1);
    slope -= rate * slopeGradient;
    intercept -= rate * interceptGradient;
  }
  return { method: "platt", slope, intercept };
}

function metrics(predictions: number[], labels: number[]) {
  const count = predictions.length;
  const brier = count ? predictions.reduce((sum, p, i) => sum + (p - labels[i]) ** 2, 0) / count : 0;
  const logLoss = count
    ? predictions.reduce((sum, p, i) => sum - labels[i] * Math.log(Math.max(p, 1e-6)) - (1 - labels[i]) * Math.log(Math.max(1 - p, 1e-6)), 0) / count
    : 0;
  let concordant = 0;
  let pairs = 0;
  for (let i = 0; i < count; i += 1) for (let j = 0; j < count; j += 1) {
    if (labels[i] !== 1 || labels[j] !== 0) continue;
    pairs += 1;
    concordant += predictions[i] > predictions[j] ? 1 : predictions[i] === predictions[j] ? 0.5 : 0;
  }
  return { brierScore: brier, logLoss, auc: pairs ? concordant / pairs : 0.5, count };
}

function fitHistoryAndScore(history: Example[], validation: Example[]) {
  const calibrationCount = Math.max(6, Math.ceil(history.length * 0.2));
  const training = history.slice(0, history.length - calibrationCount);
  const calibration = history.slice(-calibrationCount);
  if (training.length < 20 || calibration.length < 6 || validation.length < 5) return null;
  const { means, scales } = standardizer(training);
  const fitted = trainLogistic(training, means, scales);
  const rawPredict = (row: Example) => {
    const z = standardized(row.x, means, scales);
    return sigmoid(fitted.intercept + fitted.weights.reduce((sum, weight, index) => sum + weight * z[index], 0));
  };
  const calibrator = fitPlatt(calibration.map(rawPredict), calibration.map((row) => row.y));
  const challengerPredict = (row: Example) => sigmoid(calibrator.slope * logit(rawPredict(row)) + calibrator.intercept);
  const baselineCalibration = fitPlatt(
    calibration.map((row) => Math.max(0.01, Math.min(0.99, 1 - row.x[0] / 100))),
    calibration.map((row) => row.y)
  );
  const championPredict = (row: Example) => {
    const raw = Math.max(0.01, Math.min(0.99, 1 - row.x[0] / 100));
    return sigmoid(baselineCalibration.slope * logit(raw) + baselineCalibration.intercept);
  };
  const labels = validation.map((row) => row.y);
  const challengerPredictions = validation.map(challengerPredict);
  const championPredictions = validation.map(championPredict);
  return {
    trainingCount: training.length,
    calibrationCount: calibration.length,
    validationCount: validation.length,
    challengerMetrics: metrics(challengerPredictions, labels),
    championMetrics: metrics(championPredictions, labels),
    challengerPredictions,
    championPredictions,
    actualRisk: labels
  };
}

export function rollingChronologicalEntryRiskExperiment(rows: Example[], foldSize = 10) {
  const sorted = [...rows].sort((a, b) => a.at.getTime() - b.at.getTime() || a.paperPositionId.localeCompare(b.paperPositionId));
  const folds: Array<NonNullable<ReturnType<typeof fitHistoryAndScore>> & {
    fold: number;
    trainingThrough: string | null;
    validationStart: string | null;
    validationEnd: string | null;
  }> = [];
  for (let validationStart = 30; validationStart < sorted.length; validationStart += foldSize) {
    const history = sorted.slice(0, validationStart);
    const validation = sorted.slice(validationStart, Math.min(sorted.length, validationStart + foldSize));
    const result = fitHistoryAndScore(history, validation);
    if (!result) continue;
    folds.push({
      fold: folds.length + 1,
      trainingThrough: history.at(-1)?.at.toISOString() ?? null,
      validationStart: validation[0]?.at.toISOString() ?? null,
      validationEnd: validation.at(-1)?.at.toISOString() ?? null,
      ...result
    });
  }
  const weighted = (selector: (fold: typeof folds[number]) => number) => {
    const count = folds.reduce((sum, fold) => sum + fold.validationCount, 0);
    return count ? folds.reduce((sum, fold) => sum + selector(fold) * fold.validationCount, 0) / count : 0;
  };
  return {
    status: folds.length >= 3 ? "EVALUATED" as const : "INSUFFICIENT_FOLDS" as const,
    foldCount: folds.length,
    folds,
    aggregate: {
      challengerBrierScore: weighted((fold) => fold.challengerMetrics.brierScore),
      championBrierScore: weighted((fold) => fold.championMetrics.brierScore),
      challengerLogLoss: weighted((fold) => fold.challengerMetrics.logLoss),
      championLogLoss: weighted((fold) => fold.championMetrics.logLoss),
      challengerAuc: weighted((fold) => fold.challengerMetrics.auc),
      championAuc: weighted((fold) => fold.championMetrics.auc),
      challengerWinningFolds: folds.filter((fold) =>
        fold.challengerMetrics.brierScore < fold.championMetrics.brierScore &&
        fold.challengerMetrics.logLoss < fold.championMetrics.logLoss
      ).length
    }
  };
}

export function chronologicalEntryRiskExperiment(rows: Example[]) {
  const sorted = [...rows].sort((a, b) => a.at.getTime() - b.at.getTime() || a.paperPositionId.localeCompare(b.paperPositionId));
  if (sorted.length < 30) return { status: "INSUFFICIENT_DATA" as const, sampleSize: sorted.length, required: 30 };
  const validationCount = Math.max(6, Math.ceil(sorted.length * 0.2));
  const calibrationCount = Math.max(6, Math.ceil(sorted.length * 0.2));
  const training = sorted.slice(0, sorted.length - validationCount - calibrationCount);
  const calibration = sorted.slice(training.length, sorted.length - validationCount);
  const validation = sorted.slice(-validationCount);
  const { means, scales } = standardizer(training);
  const fitted = trainLogistic(training, means, scales);
  const rawPredict = (row: Example) => {
    const z = standardized(row.x, means, scales);
    return sigmoid(fitted.intercept + fitted.weights.reduce((sum, weight, index) => sum + weight * z[index], 0));
  };
  const calibrator = fitPlatt(calibration.map(rawPredict), calibration.map((row) => row.y));
  const challengerPredict = (row: Example) => sigmoid(calibrator.slope * logit(rawPredict(row)) + calibrator.intercept);
  const baselineCalibration = fitPlatt(
    calibration.map((row) => Math.max(0.01, Math.min(0.99, 1 - row.x[0] / 100))),
    calibration.map((row) => row.y)
  );
  const championPredict = (row: Example) => {
    const raw = Math.max(0.01, Math.min(0.99, 1 - row.x[0] / 100));
    return sigmoid(baselineCalibration.slope * logit(raw) + baselineCalibration.intercept);
  };
  const challengerPredictions = validation.map(challengerPredict);
  const championPredictions = validation.map(championPredict);
  const labels = validation.map((row) => row.y);
  const challengerMetrics = metrics(challengerPredictions, labels);
  const championMetrics = metrics(championPredictions, labels);
  const challengerWins =
    validation.length >= 20 &&
    challengerMetrics.brierScore <= championMetrics.brierScore - 0.02 &&
    challengerMetrics.logLoss < championMetrics.logLoss &&
    challengerMetrics.auc >= championMetrics.auc - 0.02;
  const explain = (row: Example) => standardized(row.x, means, scales)
    .map((value, index) => ({ feature: FEATURE_NAMES[index], contribution: fitted.weights[index] * value }))
    .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution))
    .slice(0, 5);
  return {
    status: challengerWins ? "CHALLENGER_READY_FOR_REVIEW" as const : "CHAMPION_RETAINED" as const,
    training,
    calibration,
    validation,
    model: { ...fitted, means, scales },
    calibrator,
    baselineCalibration,
    challengerMetrics,
    championMetrics,
    challengerWins,
    challengerPredictions,
    championPredictions,
    explanations: validation.map(explain)
  };
}

export const entryRiskModelService = {
  async trainAndEvaluate(strategyConfigVersionId: string, identity: {
    strategyHash?: string | null;
    datasetHash?: string | null;
  } = {}) {
    const rawRows = await entryRiskModelRepository.trainingRows(strategyConfigVersionId);
    const multiTargetModels = trainMultiTargetEntryModels(rawRows);
    const targetSummary = {
      schemaVersion: "entry-learning-targets-v1",
      sampleSize: rawRows.length,
      targets: {
        expectedNetReturnAfterCosts: rawRows.map((row) => n(row.finalReturnPercent)),
        severeLoss: rawRows.map((row) => n(row.finalReturnPercent) <= -20),
        positiveNetReturn: rawRows.map((row) => n(row.finalReturnPercent) > 0),
        maximumDrawdownPercent: rawRows.map((row) => n(row.maxDrawdownPercent)),
        profitRetentionPercent: rawRows.map((row) => {
          const maxGain = Math.max(0, n(row.maxGainPercent));
          return maxGain > 0 ? Math.max(-100, Math.min(100, n(row.finalReturnPercent) / maxGain * 100)) : 0;
        }),
        executionCostPercent: rawRows.map((row) => n(row.executionCostPercent))
      },
      useForPromotion: false,
      note: "Recorded as chronological multi-target research telemetry; the calibrated severe-loss model remains the active reference until prospective validation succeeds."
    };
    const examples: Example[] = rawRows.map((row) => ({
      paperPositionId: row.paperPositionId,
      at: row.createdAt,
      x: features(row.featuresJson),
      y: n(row.finalReturnPercent) < 0 || /FALSE_POSITIVE|STOP_LOSS|LIQUIDITY_COLLAPSE|EMERGENCY_EXIT/.test(row.outcomeLabel) ? 1 : 0
    }));
    const result = chronologicalEntryRiskExperiment(examples);
    const rollingWalkForward = rollingChronologicalEntryRiskExperiment(examples);
    if (result.status === "INSUFFICIENT_DATA") return { ...result, rollingWalkForward, targetSummary, multiTargetModels };
    const globalImportance = FEATURE_NAMES.map((feature, index) => ({
      feature,
      coefficient: result.model.weights[index],
      direction: result.model.weights[index] >= 0 ? "raises_entry_risk" : "lowers_entry_risk"
    })).sort((a, b) => Math.abs(b.coefficient) - Math.abs(a.coefficient));
    const common = {
      strategyConfigVersionId,
      featureNames: [...FEATURE_NAMES],
      trainingStartAt: result.training[0]?.at ?? null,
      trainingEndAt: result.training.at(-1)?.at ?? null,
      trainingCount: result.training.length,
      calibrationCount: result.calibration.length,
      validationCount: result.validation.length,
      strategyHash: identity.strategyHash ?? null,
      datasetHash: identity.datasetHash ?? null,
      featureSchemaVersion: ENTRY_RISK_FEATURE_SCHEMA_VERSION
    };
    const championId = await entryRiskModelRepository.save({
      ...common,
      modelName: "CALIBRATED_BUY_SCORE_BASELINE",
      role: "CHAMPION",
      status: "ACTIVE_REFERENCE",
      coefficients: { scoreRiskFormula: "1 - buyScore / 100" },
      calibration: result.baselineCalibration,
      validationMetrics: result.championMetrics,
      explanation: { interpretable: true, automaticPromotion: false },
      predictions: result.validation.map((row, index) => ({
        paperPositionId: row.paperPositionId,
        partition: "VALIDATION",
        predictedRisk: result.championPredictions[index],
        actualRisk: Boolean(row.y),
        explanation: { source: "calibrated_buy_score" }
      }))
    });
    const challengerId = await entryRiskModelRepository.save({
      ...common,
      modelName: "INTERPRETABLE_LOGISTIC_ENTRY_RISK",
      role: "CHALLENGER",
      status: result.challengerWins ? "READY_FOR_MANUAL_REVIEW" : "SHADOW_TESTING",
      coefficients: {
        intercept: result.model.intercept,
        weights: Object.fromEntries(FEATURE_NAMES.map((name, index) => [name, result.model.weights[index]])),
        means: Object.fromEntries(FEATURE_NAMES.map((name, index) => [name, result.model.means[index]])),
        scales: Object.fromEntries(FEATURE_NAMES.map((name, index) => [name, result.model.scales[index]]))
      },
      calibration: result.calibrator,
      validationMetrics: result.challengerMetrics,
      explanation: { interpretable: true, automaticPromotion: false, globalImportance },
      predictions: result.validation.map((row, index) => ({
        paperPositionId: row.paperPositionId,
        partition: "VALIDATION",
        predictedRisk: result.challengerPredictions[index],
        actualRisk: Boolean(row.y),
        explanation: { topContributions: result.explanations[index] }
      }))
    });
    return {
      status: result.status,
      chronological: true,
      automaticPromotion: false,
      rollingWalkForward,
      targetSummary,
      multiTargetModels,
      championId,
      challengerId,
      championMetrics: result.championMetrics,
      challengerMetrics: result.challengerMetrics,
      sampleSize: examples.length,
      trainingCount: result.training.length,
      calibrationCount: result.calibration.length,
      validationCount: result.validation.length
    };
  },

  async latest(strategyConfigVersionId: string) {
    // Preserve every historical model in the database, but expose only the
    // latest champion/challenger cohort in the production-facing view.
    return entryRiskModelRepository.latest(strategyConfigVersionId, 2);
  }
};
