import { getLearningConfig } from "../../config/learningConfig.js";
import { strategyConfigVersionRepository } from "../../db/repositories/strategyConfigVersionRepository.js";
import { strategyImprovementSuggestionRepository } from "../../db/repositories/strategyImprovementSuggestionRepository.js";
import { strategyLearningRunRepository } from "../../db/repositories/strategyLearningRunRepository.js";
import { strategyPerformanceMetricRepository } from "../../db/repositories/strategyPerformanceMetricRepository.js";
import { tradeOutcomeRepository } from "../../db/repositories/tradeOutcomeRepository.js";
import { featurePerformanceStatsRepository } from "../../db/repositories/featurePerformanceStatsRepository.js";
import { walletSignalPerformanceRepository } from "../../db/repositories/walletSignalPerformanceRepository.js";
import { paperTradeNotificationService } from "../paperTrading/paperTradeNotificationService.js";
import { logger } from "../../utils/logger.js";
import { featureAttributionService } from "./featureAttributionService.js";
import { shadowStrategyService } from "./shadowStrategyService.js";
import { smartWalletFeedbackService } from "./smartWalletFeedbackService.js";
import { strategyConfigVersionService } from "./strategyConfigVersionService.js";
import { strategyPerformanceService } from "./strategyPerformanceService.js";
import { strategySuggestionService } from "./strategySuggestionService.js";
import { tradeOutcomeLabelingService } from "./tradeOutcomeLabelingService.js";
import type { TradeOutcomeAnalysis } from "./types.js";
import { walkForwardEvaluationService } from "./walkForwardEvaluationService.js";
import { shadowExitEvaluationService } from "./shadowExitEvaluationService.js";
import { ENTRY_RISK_FEATURE_SCHEMA_VERSION, entryRiskModelService } from "./entryRiskModelService.js";
import { entryStrategyChallengerService } from "./entryStrategyChallengerService.js";
import { v5StrategyChallengerService } from "./v5StrategyChallengerService.js";
import { tradeFeatureSnapshotRepository } from "../../db/repositories/tradeFeatureSnapshotRepository.js";
import { learningHealthService } from "./learningHealthService.js";
import { strategyRuntimeConfigService } from "./strategyRuntimeConfigService.js";
import { verifyLearningRunReproducibility } from "./learningRunReproducibilityService.js";
import { rejectedOpportunityLearningService } from "./rejectedOpportunityLearningService.js";
import { learningSourceValueService } from "./learningSourceValueService.js";
import { entryRiskModelRepository } from "../../db/repositories/entryRiskModelRepository.js";

const MIN_NEW_OUTCOMES_PER_LEARNING_RUN = 5;

export const strategyLearningService = {
  async status() {
    const config = getLearningConfig();
    const active = await strategyConfigVersionRepository.ensureActiveDefault();
    const totalAnalyzed = await tradeOutcomeRepository.count(active.id);
    const unanalyzed = await tradeOutcomeRepository.unanalyzedClosedPositions(200, active.id);
    const lastRun = await strategyLearningRunRepository.latest();
    const suggestions = await strategyImprovementSuggestionRepository.list(undefined, 200);
    const shadowResults = await shadowStrategyService.listResults();
    const entryChallenger = await entryStrategyChallengerService.report();
    const v5Challenger = await v5StrategyChallengerService.report();
    return {
      enabled: config.enabled,
      activeStrategyConfigVersion: active,
      totalAnalyzedPaperTrades: totalAnalyzed,
      performanceScope: { strategyConfigVersionId: active.id, legacyTradesExcluded: true },
      unanalyzedCompletedTrades: unanalyzed.length,
      lastLearningRun: lastRun,
      pendingSuggestions: suggestions.filter((item) => ["DRAFT", "SHADOW_TESTING", "READY_FOR_REVIEW"].includes(item.status)).length,
      shadowConfigsActive: shadowResults.length > 0,
      manualApprovalRequired: config.requireManualApprovalForPromotion,
      realTradingEnabledByLearning: false,
      paperOnly: true,
      entryChallenger,
      v5Challenger
    };
  },

  async analyzeTrade(paperPositionId: string) {
    const config = getLearningConfig();
    if (!config.postTradeAnalysisEnabled) return null;
    const completeness = await tradeOutcomeRepository.learningTelemetryCompleteness(paperPositionId);
    if (!completeness.complete) {
      logger.warn("[INCOMPLETE_TRADE_EXCLUDED_FROM_LEARNING]", {
        paperPositionId,
        reasons: completeness.reasons
      });
      return null;
    }
    const entrySnapshot = await tradeFeatureSnapshotRepository.findEntryForPosition(paperPositionId);
    const entryStrategyConfigVersionId = entrySnapshot?.strategyConfigVersionId
      ? String(entrySnapshot.strategyConfigVersionId)
      : null;
    if (!entryStrategyConfigVersionId) {
      logger.warn("[LEGACY_TRADE_EXCLUDED_FROM_LEARNING]", { paperPositionId });
      return null;
    }
    const analysis = await tradeOutcomeLabelingService.analyzePaperPosition(
      paperPositionId,
      entryStrategyConfigVersionId
    );
    if (!analysis) return null;
    const saved = await tradeOutcomeRepository.upsert(analysis);
    if (analysis.buySignalId) {
      await entryStrategyChallengerService.finalizeOutcome({
        buySignalId: analysis.buySignalId,
        outcomeLabel: analysis.outcomeLabel,
        finalReturnPercent: analysis.finalReturnPercent,
        realizedPnlUsd: analysis.realizedPnlUsd,
        maxDrawdownPercent: analysis.maxDrawdownPercent
      });
    }
    await shadowExitEvaluationService.finalizePosition(paperPositionId, analysis.finalReturnPercent);
    logger.info("[TRADE_OUTCOME_LABELED]", { paperPositionId, outcome: analysis.outcomeLabel });
    logger.info("[TRADE_QUALITY_SCORED]", { paperPositionId, score: analysis.tradeQualityScore });
    if (config.postTradeLearningTelegram) {
      void paperTradeNotificationService.sendPostTradeLearningSummary({
        tokenAddress: analysis.tokenAddress,
        outcomeLabel: analysis.outcomeLabel,
        tradeQualityScore: analysis.tradeQualityScore,
        finalReturnPercent: analysis.finalReturnPercent,
        maxGainPercent: analysis.maxGainPercent,
        holdTimeMinutes: analysis.holdTimeMinutes,
        exitReason: analysis.exitReason
      }).catch((error) => {
        logger.warn("[PAPER_LEARNING_TELEGRAM_ERROR]", {
          paperPositionId,
          error: error instanceof Error ? error.message : "Unknown Telegram learning summary error"
        });
      });
    }
    return saved;
  },

  async run() {
    const config = getLearningConfig();
    if (!config.enabled) return { status: "disabled", analyzed: 0, suggestions: [] };
    const active = await strategyConfigVersionRepository.ensureActiveDefault();
    const rejectedOpportunityRepair = await rejectedOpportunityLearningService.finalizeMatured();
    const repairedEntryComparisons = await entryStrategyChallengerService.repairMissingFinalizations();
    if (repairedEntryComparisons > 0) {
      logger.info("[ENTRY_CHALLENGER_OUTCOMES_REPAIRED]", { repaired: repairedEntryComparisons });
    }
    const shadowReplayRepair = await shadowExitEvaluationService.repairMissingReplays(active.id);
    if (shadowReplayRepair.failures.length > 0) {
      logger.warn("[SHADOW_REPLAY_REPAIR_PARTIAL]", shadowReplayRepair);
    } else if (shadowReplayRepair.repaired > 0) {
      logger.info("[SHADOW_REPLAY_REPAIRED]", shadowReplayRepair);
    }
    // Label every complete prospective lane with its own entry strategy ID.
    // The active V3 training query remains strategy-scoped, so this makes V5
    // learnable without mixing V5 outcomes into V3.
    const unanalyzedBeforeRun = await tradeOutcomeRepository.unanalyzedClosedPositions(100);
    const newlyAnalyzed = [];
    for (const positionId of unanalyzedBeforeRun) {
      const analyzed = await this.analyzeTrade(positionId);
      if (analyzed) newlyAnalyzed.push(analyzed);
    }
    const previousRun = await strategyLearningRunRepository.latestCompletedForStrategy(active.id);
    const cohortThrough = new Date();
    const pendingOutcomeCount = await tradeOutcomeRepository.countCreatedInCohort({
      strategyConfigVersionId: active.id,
      after: previousRun?.startedAt ?? null,
      through: cohortThrough
    });
    if (pendingOutcomeCount < MIN_NEW_OUTCOMES_PER_LEARNING_RUN) {
      return {
        status: "skipped",
        analyzed: newlyAnalyzed.length,
        newOutcomeCount: pendingOutcomeCount,
        minimumNewOutcomes: MIN_NEW_OUTCOMES_PER_LEARNING_RUN,
        reason: `Waiting for ${MIN_NEW_OUTCOMES_PER_LEARNING_RUN} new completed outcomes before running the next chronological learning cohort.`,
        repairedEntryComparisons,
        rejectedOpportunityRepair,
        shadowReplayRepair
      };
    }
    const run = await strategyLearningRunRepository.start(active.id, `new_outcomes_${pendingOutcomeCount}`);
    const runCohortThrough = run.startedAt;
    const newOutcomeCount = await tradeOutcomeRepository.countCreatedInCohort({
      strategyConfigVersionId: active.id,
      after: previousRun?.startedAt ?? null,
      through: runCohortThrough
    });
    logger.info("[LEARNING_RUN_STARTED]", {
      runId: run.id,
      strategyConfigVersionId: active.id,
      newOutcomeCount,
      cohortThrough: runCohortThrough.toISOString()
    });
    try {
      const outcomes = await tradeOutcomeRepository.list({
        limit: 500,
        strategyConfigVersionId: active.id,
        through: runCohortThrough
      }) as unknown as TradeOutcomeAnalysis[];
      const runtime = await strategyRuntimeConfigService.resolve(true);
      const datasetHash = createHash("sha256").update(JSON.stringify(
        [...outcomes]
          .sort((a, b) => a.paperPositionId.localeCompare(b.paperPositionId))
          .map((outcome) => ({
            paperPositionId: outcome.paperPositionId,
            finalReturnPercent: outcome.finalReturnPercent,
            maxDrawdownPercent: outcome.maxDrawdownPercent,
            outcomeLabel: outcome.outcomeLabel,
            createdAt: outcome.createdAt
          }))
      )).digest("hex");
      const metrics = strategyPerformanceService.calculateWindows(outcomes, config.learningWindows);
      const walkForward = walkForwardEvaluationService.evaluate(outcomes);
      await strategyPerformanceService.persistWindows(active.id, metrics);
      await featureAttributionService.updateStats(active.id, outcomes);
      await smartWalletFeedbackService.updateFromOutcomes(active.id, outcomes);
      const entryRiskExperiment = await entryRiskModelService.trainAndEvaluate(active.id, {
        strategyHash: runtime.strategyHash,
        datasetHash
      });
      const sourceValueAttribution = await learningSourceValueService.evaluateAndPersist({
        strategyConfigVersionId: active.id,
        datasetHash,
        rows: await entryRiskModelRepository.trainingRows(active.id)
      });
      const v5ProspectiveResearch = await v5StrategyChallengerService.report();
      const suggestions = config.autoConfigSuggestionsEnabled
        ? await strategySuggestionService.createSafeSuggestions(active.id, outcomes)
        : [];
      const resultJson = {
        schemaVersion: "learning-run-result-v2",
        cohortThrough: runCohortThrough.toISOString(),
        strategy: {
          id: runtime.strategyConfigVersionId,
          version: runtime.strategyVersion,
          name: runtime.strategyName,
          hash: runtime.strategyHash
        },
        dataset: { hash: datasetHash, outcomeCount: outcomes.length },
        featureSchemaVersion: ENTRY_RISK_FEATURE_SCHEMA_VERSION,
        performanceMetrics: metrics,
        outcomeWalkForward: walkForward,
        entryRiskExperiment,
        sourceValueAttribution,
        v5ProspectiveResearch,
        suggestions,
        repairs: { entryComparisons: repairedEntryComparisons, shadowExitReplays: shadowReplayRepair, rejectedOpportunities: rejectedOpportunityRepair },
        protections: { paperOnly: true, automaticPromotion: false, manualApprovalRequired: true }
      };
      const finished = await strategyLearningRunRepository.finish({
        id: run.id,
        status: "completed",
        analyzedTradeCount: newOutcomeCount,
        trainingTradeCount: Math.max(0, outcomes.length - Math.ceil(outcomes.length * 0.3)),
        validationTradeCount: Math.ceil(outcomes.length * 0.3),
        generatedSuggestionCount: suggestions.length,
        notes: `Paper-only chronological cohort evaluated through ${runCohortThrough.toISOString()} (${newOutcomeCount} new outcomes; ${newlyAnalyzed.length} newly labeled). Walk-forward status: ${walkForward.status}. Entry-risk experiment: ${entryRiskExperiment.status}. No config was applied automatically.`,
        resultJson,
        strategyHash: runtime.strategyHash,
        featureSchemaVersion: ENTRY_RISK_FEATURE_SCHEMA_VERSION,
        datasetHash
      });
      const reproducibility = verifyLearningRunReproducibility(finished as {
        resultJson?: Record<string, unknown> | null;
        strategyHash?: string | null;
        featureSchemaVersion?: string | null;
        datasetHash?: string | null;
      } | null);
      if (!reproducibility.verified) {
        throw new Error(`Learning run persistence verification failed: ${reproducibility.missing.join(", ")}`);
      }
      logger.info("[LEARNING_RUN_FINISHED]", { runId: run.id, analyzed: newOutcomeCount, suggestions: suggestions.length });
      return {
        run: finished,
        reproducibility,
        analyzed: newOutcomeCount,
        newlyLabeled: newlyAnalyzed.length,
        metrics,
        walkForward,
        entryRiskExperiment,
        suggestions,
        shadowReplayRepair
      };
    } catch (error) {
      await strategyLearningRunRepository.finish({
        id: run.id,
        status: "failed",
        analyzedTradeCount: 0,
        notes: error instanceof Error ? error.message : "Unknown learning error",
        resultJson: {
          schemaVersion: "learning-run-result-v2",
          error: error instanceof Error ? error.message : "Unknown learning error",
          cohortThrough: runCohortThrough.toISOString()
        }
      });
      throw error;
    }
  },

  async performance() {
    const active = await strategyConfigVersionRepository.ensureActiveDefault();
    return strategyPerformanceMetricRepository.latest(active.id);
  },

  async tradeOutcomes() {
    const active = await strategyConfigVersionRepository.ensureActiveDefault();
    return tradeOutcomeRepository.list({ limit: 200, strategyConfigVersionId: active.id });
  },

  async featurePerformance() {
    const active = await strategyConfigVersionRepository.ensureActiveDefault();
    return featurePerformanceStatsRepository.list(200, active.id);
  },

  async walletPerformance() {
    const active = await strategyConfigVersionRepository.ensureActiveDefault();
    return walletSignalPerformanceRepository.list(200, active.id);
  },

  shadowExitPerformance() {
    return shadowExitEvaluationService.report();
  },

  async entryRiskModels() {
    const active = await strategyConfigVersionRepository.ensureActiveDefault();
    return entryRiskModelService.latest(active.id);
  },

  learningHealth() {
    return learningHealthService.report();
  },

  async suggestions() {
    return strategyImprovementSuggestionRepository.list(undefined, 200);
  },

  async suggestionDetail(id: string) {
    return strategyImprovementSuggestionRepository.find(id);
  },

  async startShadowTest(id: string) {
    return shadowStrategyService.startSuggestionShadowTest(id);
  },

  async configs() {
    return strategyConfigVersionService.list();
  },

  async approveSuggestion(id: string, confirm: string) {
    return strategyConfigVersionService.approveSuggestion(id, confirm);
  },

  async rejectSuggestion(id: string, notes?: string | null) {
    return strategyConfigVersionService.rejectSuggestion(id, notes);
  },

  async activateConfig(id: string, confirm: string) {
    return strategyConfigVersionService.activate(id, confirm);
  },

  async rollbackConfig(id: string, confirm: string) {
    return strategyConfigVersionService.rollback(id, confirm);
  }
};
import { createHash } from "node:crypto";
