import { chronologicalEntryRiskExperiment, rollingChronologicalEntryRiskExperiment } from "../src/services/learning/entryRiskModelService.js";
import { jsonbStringArray } from "../src/db/repositories/entryRiskModelRepository.js";

const encodedFeatureNames = jsonbStringArray(["buyScore", "holderChange"]);
if (encodedFeatureNames !== '["buyScore","holderChange"]') {
  throw new Error("Feature names must be encoded as JSON for the JSONB database column.");
}

const example = (index: number) => {
  const risk = index % 2;
  return {
    paperPositionId: `position-${String(index).padStart(3, "0")}`,
    at: new Date(Date.UTC(2026, 0, 1, 0, index)),
    x: [
      75,
      0.08,
      0.2,
      risk ? 0.35 : 0.7,
      risk ? -8 : 8,
      risk ? -15 : 15,
      4,
      risk ? -5 : 5,
      risk ? 0.5 : 1.5,
      65,
      0,
      risk ? -4 : 4
    ],
    y: risk
  };
};

const tooSmall = chronologicalEntryRiskExperiment(Array.from({ length: 29 }, (_, index) => example(index)));
if (tooSmall.status !== "INSUFFICIENT_DATA") throw new Error("Model trained below its minimum sample size.");

const result = chronologicalEntryRiskExperiment(Array.from({ length: 100 }, (_, index) => example(index)));
if (result.status === "INSUFFICIENT_DATA") throw new Error("Model did not train on a sufficient sample.");
if (result.training.at(-1)!.at >= result.calibration[0].at) throw new Error("Training and calibration partitions are not chronological.");
if (result.calibration.at(-1)!.at >= result.validation[0].at) throw new Error("Calibration and validation partitions are not chronological.");
if (!result.challengerWins) throw new Error("Clearly superior challenger did not beat the calibrated baseline.");
if (result.challengerMetrics.brierScore >= result.championMetrics.brierScore) throw new Error("Challenger Brier score did not improve.");
if (result.explanations.some((items) => items.length === 0)) throw new Error("Predictions are missing feature explanations.");
const rolling = rollingChronologicalEntryRiskExperiment(Array.from({ length: 100 }, (_, index) => example(index)));
if (rolling.status !== "EVALUATED" || rolling.foldCount < 3) throw new Error("Rolling-origin model refits were not evaluated.");
if (rolling.folds.some((fold) => fold.validationCount > 10 || fold.trainingThrough! >= fold.validationStart!)) {
  throw new Error("Rolling model folds are not strictly chronological and isolated.");
}

console.log("✅ Calibrated entry-risk champion/challenger checks passed");
