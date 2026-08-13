import { entryRiskModelRepository } from "../../db/repositories/entryRiskModelRepository.js";
import { strategyConfigVersionRepository } from "../../db/repositories/strategyConfigVersionRepository.js";
import { strategyLearningRunRepository } from "../../db/repositories/strategyLearningRunRepository.js";
import { tradeOutcomeRepository } from "../../db/repositories/tradeOutcomeRepository.js";
import { entryStrategyChallengerService } from "./entryStrategyChallengerService.js";
import { v5StrategyChallengerService } from "./v5StrategyChallengerService.js";
import { v8LowCapChallengerService } from "./v8LowCapChallengerService.js";
import { shadowExitEvaluationService } from "./shadowExitEvaluationService.js";
import { strategyRuntimeConfigService } from "./strategyRuntimeConfigService.js";
import { verifyLearningRunReproducibility } from "./learningRunReproducibilityService.js";
import { prisma } from "../../db/client.js";

const DRIFT_FEATURES = [
  "buyScore",
  "liquidityToMarketCapRatio",
  "volumeToLiquidityRatio5m",
  "buyPressure5m",
  "priceChange5m",
  "rollingVolumeAcceleration",
  "contextualConfidencePercent"
];

function number(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function mean(values: number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function standardDeviation(values: number[]) {
  if (values.length < 2) return 0;
  const average = mean(values);
  return Math.sqrt(values.reduce((sum, value) => sum + (value - average) ** 2, 0) / (values.length - 1));
}

export function calculateFeatureDrift(rows: Array<{ featuresJson: Record<string, unknown> }>) {
  if (rows.length < 30) return { status: "INSUFFICIENT_DATA", sampleSize: rows.length, features: [] };
  const split = Math.max(20, Math.floor(rows.length * 0.7));
  const baseline = rows.slice(0, split);
  const recent = rows.slice(split);
  const features = DRIFT_FEATURES.map((feature) => {
    const baselineValues = baseline.flatMap((row) => {
      const value = number(row.featuresJson[feature]);
      return value === null ? [] : [value];
    });
    const recentValues = recent.flatMap((row) => {
      const value = number(row.featuresJson[feature]);
      return value === null ? [] : [value];
    });
    const pooledScale = Math.max(standardDeviation(baselineValues), 1e-9);
    const standardizedMeanShift = Math.abs(mean(recentValues) - mean(baselineValues)) / pooledScale;
    return {
      feature,
      standardizedMeanShift,
      baselineMean: mean(baselineValues),
      recentMean: mean(recentValues),
      baselineMissingRate: 1 - baselineValues.length / baseline.length,
      recentMissingRate: 1 - recentValues.length / recent.length,
      drifted: standardizedMeanShift >= 0.75 ||
        Math.abs((1 - recentValues.length / recent.length) - (1 - baselineValues.length / baseline.length)) >= 0.2
    };
  });
  const drifted = features.filter((feature) => feature.drifted).length;
  return {
    status: drifted >= 3 ? "HIGH_DRIFT" : drifted > 0 ? "WATCH" : "STABLE",
    sampleSize: rows.length,
    baselineCount: baseline.length,
    recentCount: recent.length,
    driftedFeatureCount: drifted,
    features
  };
}

export const learningHealthService = {
  async report() {
    const active = await strategyConfigVersionRepository.ensureActiveDefault();
    const [rows, lastRun, outcomeCount, runtime, entryChallenger, v5Challenger, v8Challenger, shadowExits, latestModels] = await Promise.all([
      entryRiskModelRepository.trainingRows(active.id),
      strategyLearningRunRepository.latestCompletedForStrategy(active.id),
      tradeOutcomeRepository.count(active.id),
      strategyRuntimeConfigService.resolve(),
      entryStrategyChallengerService.report(),
      v5StrategyChallengerService.report(),
      v8LowCapChallengerService.report(),
      shadowExitEvaluationService.report(),
      entryRiskModelRepository.latest(active.id, 2)
    ]);
    const outcomesSinceLastRun = await tradeOutcomeRepository.countCreatedInCohort({
      strategyConfigVersionId: active.id,
      after: lastRun?.startedAt ?? null,
      through: new Date()
    });
    const [v5IdentityRows, rejectedRows, sourceValue] = await Promise.all([
      prisma.$queryRaw<Array<{ total: number; corrected: number; historicalAuditOnly: number; incomplete: number }>>`
        SELECT count(*)::int AS total,
          count(*) FILTER (WHERE identity_complete=true)::int AS corrected,
          count(*) FILTER (WHERE decision_schema_version IS NULL)::int AS "historicalAuditOnly",
          count(*) FILTER (WHERE decision_schema_version IS NOT NULL AND identity_complete=false)::int AS incomplete
        FROM v5_paper_decisions
      `,
      prisma.$queryRaw<Array<{ total: number; eligible: number }>>`
        SELECT count(*)::int AS total,count(*) FILTER (WHERE eligible_for_learning=true)::int AS eligible
        FROM learning_opportunity_outcomes
      `,
      prisma.$queryRaw<Array<Record<string, unknown>>>`
        SELECT DISTINCT ON (source_name) source_name AS source,sample_count AS "sampleCount",
          coverage_percent AS "coveragePercent",incremental_value_percent AS "incrementalValuePercent",
          status,created_at AS "createdAt"
        FROM learning_source_value_results ORDER BY source_name,created_at DESC
      `
    ]);
    const completeness = {
      total: rows.length,
      actualParticipantsAvailable: rows.filter((row) => row.featuresJson.actualUniqueParticipants5m !== null && row.featuresJson.actualUniqueParticipants5m !== undefined).length,
      holderChangeAvailable: rows.filter((row) =>
        row.featuresJson.validatedHolderConcentrationChange !== null &&
        row.featuresJson.validatedHolderConcentrationChange !== undefined
      ).length,
      volumeAccelerationAvailable: rows.filter((row) => row.featuresJson.rollingVolumeAcceleration !== null && row.featuresJson.rollingVolumeAcceleration !== undefined).length
    };
    const systemStatus = lastRun && runtime.strategyConfigVersionId === active.id ? "OPERATIONAL" : "DEGRADED";
    const participantCoverage = rows.length ? completeness.actualParticipantsAvailable / rows.length : 0;
    const holderCoverage = rows.length ? completeness.holderChangeAvailable / rows.length : 0;
    const replayIntegrity = shadowExits[0]?.replayIntegrity ?? null;
    const prospectiveReplayIntegrity = shadowExits[0]?.prospectiveReplayIntegrity ?? null;
    const dataStatus = participantCoverage >= 0.5 && holderCoverage >= 0.5 ? "HEALTHY" : "LIMITED";
    const modelStatus = lastRun?.resultJson
      ? "CURRENT_COHORT_EVALUATED"
      : latestModels.length ? "BASELINE_RETAINED_PENDING_NEW_COHORT" : "AWAITING_REPRODUCIBLE_COHORT";
    const reproducibilityVerification = verifyLearningRunReproducibility(lastRun);
    const evidenceStatus = replayIntegrity && replayIntegrity.validPositions >= 25 && entryChallenger.regimeGatePassed
      ? "PROMOTION_EVIDENCE_AVAILABLE" : "INSUFFICIENT_PROMOTION_EVIDENCE";
    const actionableIssues = [
      outcomesSinceLastRun >= 5 && !lastRun?.resultJson
        ? { code: "LEARNING_RUN_DUE", severity: "HIGH", message: "A reproducible learning cohort is due but has not completed." } : null,
      lastRun && !reproducibilityVerification.verified
        ? { code: "REPRODUCIBILITY_PENDING", severity: "HIGH", message: `Latest completed run is missing: ${reproducibilityVerification.missing.join(", ")}.` } : null,
      prospectiveReplayIntegrity?.checkedPositions > 0 && !prospectiveReplayIntegrity.targetMet
        ? { code: "REPLAY_PARITY_BELOW_TARGET", severity: "HIGH", message: `Prospective replay parity is ${prospectiveReplayIntegrity.validPercent?.toFixed(1)}%; target is 95%.` } : null,
      participantCoverage < 0.5
        ? { code: "PARTICIPANT_COVERAGE_LOW", severity: "MEDIUM", message: "Actual participant coverage is below 50%; missing values remain explicitly marked." } : null,
      holderCoverage < 0.5
        ? { code: "HOLDER_COVERAGE_LOW", severity: "MEDIUM", message: "Holder-flow coverage is below 50%; no estimates are substituted." } : null,
      entryChallenger.funnel?.pendingFinalization > 0
        ? { code: "SHADOW_FINALIZATION_PENDING", severity: "MEDIUM", message: `${entryChallenger.funnel.pendingFinalization} accepted V4 comparison(s) await closure/finalization.` } : null,
      latestModels.some((model) => !model.strategyHash || !model.datasetHash || !model.featureSchemaVersion)
        ? { code: "MODEL_IDENTITY_PENDING", severity: "HIGH", message: "The currently displayed model cohort predates identity hashing; the next verified learning run must replace it." } : null
      ,(v5IdentityRows[0]?.incomplete ?? 0) > 0
        ? { code: "V5_IDENTITY_INCOMPLETE", severity: "HIGH", message: `${v5IdentityRows[0]?.incomplete} recent V5 decision(s) lack corrected learning identity.` } : null
    ].filter((issue): issue is { code: string; severity: string; message: string } => issue !== null);
    return {
      status: systemStatus,
      healthDimensions: {
        system: systemStatus,
        data: dataStatus,
        model: modelStatus,
        evidence: evidenceStatus
      },
      activeStrategy: {
        id: active.id,
        version: active.version,
        name: active.name,
        hash: runtime.strategyHash,
        learnedOverridesApplied: runtime.learnedOverridesApplied
      },
      cohort: {
        completedOutcomes: outcomeCount,
        outcomesSinceLastRun,
        nextEvaluationAt: 5,
        lastSuccessfulRunAt: lastRun?.finishedAt ?? null
      },
      reproducibility: {
        verified: reproducibilityVerification.verified,
        missing: reproducibilityVerification.missing,
        resultPersisted: Boolean(lastRun?.resultJson),
        strategyHash: lastRun?.strategyHash ?? null,
        featureSchemaVersion: lastRun?.featureSchemaVersion ?? null,
        datasetHash: lastRun?.datasetHash ?? null,
        cohortThrough: reproducibilityVerification.cohortThrough,
        rollingModelWalkForward: ((lastRun?.resultJson?.entryRiskExperiment as Record<string, unknown> | undefined)
          ?.rollingWalkForward as Record<string, unknown> | undefined) ?? null
      },
      completeness,
      drift: calculateFeatureDrift(rows),
      entryChallenger: {
        status: entryChallenger.status,
        acceptedCompletedTrades: entryChallenger.challengerMetrics.count,
        requiredAcceptedTrades: 25,
        promotionAllowed: entryChallenger.promotionAllowed,
        regimeGatePassed: entryChallenger.regimeGatePassed,
        evidenceCohorts: entryChallenger.evidenceCohorts,
        funnel: entryChallenger.funnel,
        measuredRegimes: entryChallenger.byRegime?.map((regime) => ({
          regime: regime.regime,
          comparableTrades: regime.challengerMetrics.count,
          adequatelySampled: regime.challengerMetrics.count >= 10
        })) ?? []
      },
      v5Challenger: {
        status: v5Challenger.status,
        acceptedCompletedTrades: v5Challenger.funnel.acceptedCompleted,
        requiredAcceptedTrades: v5Challenger.requiredAcceptedTrades,
        promotionAllowed: v5Challenger.promotionAllowed,
        replayCoverageComplete: v5Challenger.replayCoverageComplete,
        funnel: v5Challenger.funnel,
        selectionMetrics: v5Challenger.selectionMetrics,
        compositePolicyMetrics: v5Challenger.compositePolicyMetrics,
        activePolicyMetrics: v5Challenger.activePolicyMetrics,
        measuredRegimes: v5Challenger.measuredRegimes
      },
      v8Challenger,
      v5LearningIdentity: v5IdentityRows[0] ?? { total: 0, corrected: 0, historicalAuditOnly: 0, incomplete: 0 },
      rejectedOpportunityEvidence: rejectedRows[0] ?? { total: 0, eligible: 0 },
      sourceValueAttribution: sourceValue,
      exits: {
        strategiesEvaluated: shadowExits.length,
        readyForReview: shadowExits.filter((strategy) => strategy.promotionAllowed).length,
        replayIntegrity,
        prospectiveReplayIntegrity,
        best: [...shadowExits].sort((a, b) => b.meanImprovementPercent - a.meanImprovementPercent)[0] ?? null
      },
      protections: {
        paperOnly: true,
        automaticPromotion: false,
        manualApprovalRequired: true,
        approvedConfigOnlyActivation: true
      },
      actionableIssues
    };
  }
};
