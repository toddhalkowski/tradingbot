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

export const strategyLearningService = {
  async status() {
    const config = getLearningConfig();
    const active = await strategyConfigVersionRepository.ensureActiveDefault();
    const totalAnalyzed = await tradeOutcomeRepository.count();
    const unanalyzed = await tradeOutcomeRepository.unanalyzedClosedPositions(200);
    const lastRun = await strategyLearningRunRepository.latest();
    const suggestions = await strategyImprovementSuggestionRepository.list(undefined, 200);
    const shadowResults = await shadowStrategyService.listResults();
    return {
      enabled: config.enabled,
      activeStrategyConfigVersion: active,
      totalAnalyzedPaperTrades: totalAnalyzed,
      unanalyzedCompletedTrades: unanalyzed.length,
      lastLearningRun: lastRun,
      pendingSuggestions: suggestions.filter((item) => ["DRAFT", "SHADOW_TESTING", "READY_FOR_REVIEW"].includes(item.status)).length,
      shadowConfigsActive: shadowResults.length > 0,
      manualApprovalRequired: config.requireManualApprovalForPromotion,
      realTradingEnabledByLearning: false,
      paperOnly: true
    };
  },

  async analyzeTrade(paperPositionId: string) {
    const config = getLearningConfig();
    if (!config.postTradeAnalysisEnabled) return null;
    const active = await strategyConfigVersionRepository.ensureActiveDefault();
    const analysis = await tradeOutcomeLabelingService.analyzePaperPosition(paperPositionId, active.id);
    if (!analysis) return null;
    const saved = await tradeOutcomeRepository.upsert(analysis);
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
    const run = await strategyLearningRunRepository.start(active.id);
    logger.info("[LEARNING_RUN_STARTED]", { runId: run.id, strategyConfigVersionId: active.id });
    try {
      const unanalyzed = await tradeOutcomeRepository.unanalyzedClosedPositions(100);
      const newlyAnalyzed = [];
      for (const positionId of unanalyzed) {
        const analyzed = await this.analyzeTrade(positionId);
        if (analyzed) newlyAnalyzed.push(analyzed);
      }
      const outcomes = await tradeOutcomeRepository.list({ limit: 500, strategyConfigVersionId: active.id }) as unknown as TradeOutcomeAnalysis[];
      const metrics = strategyPerformanceService.calculateWindows(outcomes, config.learningWindows);
      const walkForward = walkForwardEvaluationService.evaluate(outcomes);
      await strategyPerformanceService.persistWindows(active.id, metrics);
      await featureAttributionService.updateStats(active.id, outcomes);
      await smartWalletFeedbackService.updateFromOutcomes(active.id, outcomes);
      const suggestions = config.autoConfigSuggestionsEnabled
        ? await strategySuggestionService.createSafeSuggestions(active.id, outcomes)
        : [];
      const finished = await strategyLearningRunRepository.finish({
        id: run.id,
        status: "completed",
        analyzedTradeCount: newlyAnalyzed.length,
        trainingTradeCount: Math.max(0, outcomes.length - Math.ceil(outcomes.length * 0.3)),
        validationTradeCount: Math.ceil(outcomes.length * 0.3),
        generatedSuggestionCount: suggestions.length,
        notes: `Paper-only learning run completed. Walk-forward status: ${walkForward.status}. No config was applied automatically.`
      });
      logger.info("[LEARNING_RUN_FINISHED]", { runId: run.id, analyzed: newlyAnalyzed.length, suggestions: suggestions.length });
      return { run: finished, analyzed: newlyAnalyzed.length, metrics, walkForward, suggestions };
    } catch (error) {
      await strategyLearningRunRepository.finish({
        id: run.id,
        status: "failed",
        analyzedTradeCount: 0,
        notes: error instanceof Error ? error.message : "Unknown learning error"
      });
      throw error;
    }
  },

  async performance() {
    return strategyPerformanceMetricRepository.latest();
  },

  async tradeOutcomes() {
    return tradeOutcomeRepository.list({ limit: 200 });
  },

  async featurePerformance() {
    return featurePerformanceStatsRepository.list(200);
  },

  async walletPerformance() {
    return walletSignalPerformanceRepository.list(200);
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
