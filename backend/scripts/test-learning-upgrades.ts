import { calculateFeatureDrift } from "../src/services/learning/learningHealthService.js";
import { isActivatableStrategyStatus, isRollbackEligibleStrategy } from "../src/services/learning/strategyConfigVersionService.js";
import { timelineMilestones } from "../src/services/learning/tradeOutcomeLabelingService.js";
import { walkForwardEvaluationService } from "../src/services/learning/walkForwardEvaluationService.js";
import { verifyLearningRunReproducibility } from "../src/services/learning/learningRunReproducibilityService.js";

if (!isActivatableStrategyStatus("APPROVED") || isActivatableStrategyStatus("SHADOW_TESTING")) {
  throw new Error("Strategy activation status guard failed.");
}
if (!isRollbackEligibleStrategy({ status: "RETIRED", activatedAt: new Date() }) ||
    isRollbackEligibleStrategy({ status: "DRAFT", activatedAt: new Date() })) {
  throw new Error("Strategy rollback eligibility guard failed.");
}

const milestones = timelineMilestones({
  entryPriceUsd: 1,
  openedAt: "2026-01-01T00:00:00.000Z",
  timeline: [
    { observedAt: new Date("2026-01-01T00:01:00.000Z"), marketSnapshot: { pair: { priceUsd: 1.2 } } },
    { observedAt: new Date("2026-01-01T00:04:00.000Z"), marketSnapshot: { pair: { priceUsd: 2.1 } } },
    { observedAt: new Date("2026-01-01T00:07:00.000Z"), marketSnapshot: { pair: { priceUsd: 3.2 } } },
    { observedAt: new Date("2026-01-01T00:09:00.000Z"), marketSnapshot: { pair: { priceUsd: 5.1 } } }
  ]
});
if (milestones.timeTo2xMinutes !== 4 || milestones.timeTo3xMinutes !== 7 ||
    milestones.timeTo5xMinutes !== 9 || milestones.timeToMaxGainMinutes !== 9) {
  throw new Error("Exact persisted-timeline milestone calculation failed.");
}

const stableRows = Array.from({ length: 40 }, (_, index) => ({
  featuresJson: {
    buyScore: 70 + index % 3,
    liquidityToMarketCapRatio: 0.1,
    volumeToLiquidityRatio5m: 0.08,
    buyPressure5m: 0.62,
    priceChange5m: 8,
    rollingVolumeAcceleration: 1.1,
    contextualConfidencePercent: 70
  }
}));
if (calculateFeatureDrift(stableRows).status !== "STABLE") throw new Error("Stable features were incorrectly marked as drifted.");
const driftedRows = stableRows.map((row, index) => index < 28 ? row : ({
  featuresJson: { ...row.featuresJson, buyScore: 92, buyPressure5m: 0.35, priceChange5m: -10 }
}));
if (calculateFeatureDrift(driftedRows).status !== "HIGH_DRIFT") throw new Error("Material feature drift was not detected.");

const outcomes = Array.from({ length: 70 }, (_, index) => ({
  id: `outcome-${index}`,
  paperPositionId: `position-${index}`,
  buySignalId: null,
  strategyConfigVersionId: "strategy",
  tokenAddress: `token-${index}`,
  pairAddress: `pair-${index}`,
  outcomeLabel: index % 3 ? "SMALL_WIN" : "SMALL_LOSS",
  finalReturnPercent: index % 3 ? 4 : -3,
  finalReturnMultiple: index % 3 ? 1.04 : 0.97,
  realizedPnlUsd: index % 3 ? 0.4 : -0.3,
  maxGainPercent: 5,
  maxGainMultiple: 1.05,
  maxDrawdownPercent: -4,
  timeToMaxGainMinutes: 5,
  timeTo2xMinutes: null,
  timeTo3xMinutes: null,
  timeTo5xMinutes: null,
  holdTimeMinutes: 10,
  exitReason: "TEST",
  didHit2x: false,
  didHit3x: false,
  didHit5x: false,
  didStopOut: false,
  didEmergencyExit: false,
  didSmartWalletDumpBeforeExit: false,
  didLiquidityCollapse: false,
  didVolumeDie: false,
  wasEntryOverextended: false,
  wasLiquidityTooLow: false,
  wasSmartWalletConfirmationUseful: false,
  wasMomentumUseful: false,
  wasExitGood: true,
  wasExitTooEarly: false,
  wasExitTooLate: false,
  tradeQualityScore: 70,
  createdAt: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString()
}));
const walkForward = walkForwardEvaluationService.evaluate(outcomes);
if (walkForward.folds.length < 3 || walkForward.foldSummary.foldCount !== walkForward.folds.length) {
  throw new Error("Rolling-origin walk-forward folds were not generated.");
}

console.log("Learning activation, exact timing, drift, and rolling walk-forward checks passed.");

const completeRun = verifyLearningRunReproducibility({
  strategyHash: "strategy-hash",
  datasetHash: "dataset-hash",
  featureSchemaVersion: "feature-v1",
  resultJson: {
    cohortThrough: new Date().toISOString(),
    strategy: {},
    dataset: {},
    featureSchemaVersion: "feature-v1",
    performanceMetrics: [],
    outcomeWalkForward: {},
    entryRiskExperiment: { rollingWalkForward: {} },
    v5ProspectiveResearch: { status: "SHADOW_TESTING" },
    suggestions: []
  }
});
if (!completeRun.verified) throw new Error(`Complete learning run failed verification: ${completeRun.missing.join(", ")}`);

const incompleteRun = verifyLearningRunReproducibility({ resultJson: {} });
if (incompleteRun.verified || !incompleteRun.missing.includes("datasetHash")) {
  throw new Error("Incomplete learning run incorrectly passed reproducibility verification.");
}
