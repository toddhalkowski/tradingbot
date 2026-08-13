import type { EntryRiskTrainingRow } from "../../db/repositories/entryRiskModelRepository.js";

const FEATURES = ["buyScore", "liquidityToMarketCapRatio", "volumeToLiquidityRatio5m", "buyPressure5m",
  "priceChange5m", "rollingVolumeAcceleration", "recentLiquidityChangePercent", "actualUniqueParticipants5m",
  "validatedHolderConcentrationChange"] as const;

const num = (value: unknown) => Number.isFinite(Number(value)) ? Number(value) : 0;
const mean = (rows: number[]) => rows.length ? rows.reduce((sum, value) => sum + value, 0) / rows.length : 0;

function vector(raw: Record<string, unknown>) {
  return FEATURES.flatMap((name) => [num(raw[name]), raw[name] === null || raw[name] === undefined ? 1 : 0]);
}

function fitLinear(x: number[][], y: number[]) {
  const width = x[0]?.length ?? 0;
  const means = Array.from({ length: width }, (_, i) => mean(x.map((row) => row[i])));
  const scales = means.map((m, i) => Math.sqrt(mean(x.map((row) => (row[i] - m) ** 2))) || 1);
  const z = x.map((row) => row.map((value, i) => (value - means[i]) / scales[i]));
  const weights = Array(width).fill(0) as number[];
  let intercept = mean(y);
  for (let iteration = 0; iteration < 1200; iteration += 1) {
    const predictions = z.map((row) => intercept + row.reduce((sum, value, i) => sum + value * weights[i], 0));
    const rate = 0.025 / Math.max(1, y.length);
    intercept -= rate * predictions.reduce((sum, prediction, i) => sum + prediction - y[i], 0);
    weights.forEach((weight, i) => {
      weights[i] -= rate * (predictions.reduce((sum, prediction, row) =>
        sum + (prediction - y[row]) * z[row][i], 0) + 0.5 * weight);
    });
  }
  const predict = (row: number[]) => intercept + row.reduce((sum, value, i) =>
    sum + ((value - means[i]) / scales[i]) * weights[i], 0);
  return { intercept, weights, means, scales, predict };
}

function quantile(values: number[], q: number) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * q)))] ?? 0;
}

export function trainMultiTargetEntryModels(rows: EntryRiskTrainingRow[]) {
  if (rows.length < 40) return { status: "INSUFFICIENT_DATA", sampleSize: rows.length, required: 40 };
  const split = Math.floor(rows.length * 0.8);
  const training = rows.slice(0, split);
  const validation = rows.slice(split);
  const targets: Record<string, (row: EntryRiskTrainingRow) => number> = {
    expectedNetReturnAfterCosts: (row) => num(row.finalReturnPercent),
    expectedNetDollarReturnAfterCosts: (row) => num(row.realizedPnlUsd),
    severeLossProbability: (row) => num(row.finalReturnPercent) <= -20 ? 1 : 0,
    positiveNetReturnProbability: (row) => num(row.finalReturnPercent) > 0 ? 1 : 0,
    maximumAdverseExcursion: (row) => num(row.maxDrawdownPercent),
    maximumFavorableExcursion: (row) => num(row.maxGainPercent),
    profitRetentionPotential: (row) => num(row.maxGainPercent) > 0
      ? Math.max(-2, Math.min(2, num(row.finalReturnPercent) / num(row.maxGainPercent))) : 0,
    liquidityCollapseProbability: (row) => /LIQUIDITY_COLLAPSE/.test(row.outcomeLabel) ? 1 : 0
    ,realisticExitabilityProbability: (row) => row.realisticExitability === true ? 1 : 0
  };
  const xTrain = training.map((row) => vector(row.featuresJson));
  const xValidation = validation.map((row) => vector(row.featuresJson));
  const models = Object.fromEntries(Object.entries(targets).map(([name, target]) => {
    const yTrain = training.map(target);
    const yValidation = validation.map(target);
    const model = fitLinear(xTrain, yTrain);
    const predictions = xValidation.map((row) => model.predict(row));
    const residuals = predictions.map((prediction, index) => yValidation[index] - prediction);
    return [name, {
      target: name,
      interpretable: true,
      trainingCount: training.length,
      validationCount: validation.length,
      meanAbsoluteError: mean(residuals.map(Math.abs)),
      predictionIntervalResidual: [quantile(residuals, 0.1), quantile(residuals, 0.9)] as [number, number],
      coefficients: Object.fromEntries(FEATURES.flatMap((feature, index) => [
        [feature, model.weights[index * 2]], [`${feature}Missing`, model.weights[index * 2 + 1]]
      ])),
      validationPredictions: validation.map((row, index) => ({
        paperPositionId: row.paperPositionId,
        predicted: predictions[index],
        actual: yValidation[index]
      }))
    }];
  }));
  const completeness = rows.map((row) => FEATURES.filter((name) =>
    row.featuresJson[name] !== null && row.featuresJson[name] !== undefined).length / FEATURES.length);
  const trainingVectors = training.map((row) => vector(row.featuresJson));
  const vectorMeans = trainingVectors[0]?.map((_, index) => mean(trainingVectors.map((row) => row[index]))) ?? [];
  const vectorScales = vectorMeans.map((m, index) =>
    Math.sqrt(mean(trainingVectors.map((row) => (row[index] - m) ** 2))) || 1);
  const modelRecord = models as Record<string, {
    predictionIntervalResidual: [number, number];
    validationPredictions: Array<{ paperPositionId: string; predicted: number; actual: number }>;
  }>;
  const uncertaintyOutputs = validation.map((row, rowIndex) => {
    const candidate = xValidation[rowIndex];
    const similarHistoricalSampleCount = trainingVectors.filter((historical) => {
      const distance = Math.sqrt(historical.reduce((sum, value, index) =>
        sum + ((value - candidate[index]) / vectorScales[index]) ** 2, 0) / Math.max(1, historical.length));
      return distance <= 1.25;
    }).length;
    const featureCompletenessPercent = FEATURES.filter((name) =>
      row.featuresJson[name] !== null && row.featuresJson[name] !== undefined).length / FEATURES.length * 100;
    const net = modelRecord.expectedNetReturnAfterCosts.validationPredictions[rowIndex]?.predicted ?? 0;
    const interval = modelRecord.expectedNetReturnAfterCosts.predictionIntervalResidual;
    const severeLossProbability = Math.max(0, Math.min(1,
      modelRecord.severeLossProbability.validationPredictions[rowIndex]?.predicted ?? 1));
    const confidenceLevel = featureCompletenessPercent >= 80 && similarHistoricalSampleCount >= 20 ? "HIGH"
      : featureCompletenessPercent >= 70 && similarHistoricalSampleCount >= 10 ? "MEDIUM" : "UNKNOWN";
    return {
      paperPositionId: row.paperPositionId,
      predictedNetReturnPercent: net,
      predictionIntervalPercent: [net + interval[0], net + interval[1]],
      severeLossProbability,
      featureCompletenessPercent,
      similarHistoricalSampleCount,
      confidenceLevel,
      abstain: confidenceLevel === "UNKNOWN"
    };
  });
  return {
    status: "RESEARCH_ONLY",
    schemaVersion: "interpretable-multi-target-v2-net-dollars-exitability",
    automaticPromotion: false,
    models,
    uncertaintyOutputs,
    uncertaintyAbstention: {
      minimumFeatureCompletenessPercent: 70,
      minimumSimilarHistoricalSamples: 20,
      lowConfidenceAction: "UNKNOWN",
      averageFeatureCompletenessPercent: mean(completeness) * 100
    }
  };
}
