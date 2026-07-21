import { env } from "./env.js";

export type LearningConfig = {
  enabled: boolean;
  postTradeAnalysisEnabled: boolean;
  shadowTestingEnabled: boolean;
  autoConfigSuggestionsEnabled: boolean;
  autoConfigPromotionEnabled: boolean;
  requireManualApprovalForPromotion: boolean;
  strategyLearningIntervalMinutes: number;
  minTradesForPostTradeStats: number;
  minTradesForAutoSuggestion: number;
  minTradesForConfigPromotion: number;
  minTradesForSetupLearning: number;
  minConfidenceForSuggestion: number;
  minConfidenceForPromotion: number;
  maxConfigChangePercent: number;
  learningWindows: number[];
  shadowTestMinSignals: number;
  shadowTestMinCompletedTrades: number;
  maxPositionSizeLearnedUsd: number;
  allowLearningToChangePositionSize: boolean;
  allowLearningToDisableRiskGates: boolean;
  postTradeLearningTelegram: boolean;
  dailyLearningSummaryTelegram: boolean;
  minTradesForWalletFeedback: number;
  walletReliabilityDecayRate: number;
  walletReliabilityGainRate: number;
};

export function getLearningConfig(): LearningConfig {
  return {
    enabled: env.enableStrategyLearning,
    postTradeAnalysisEnabled: env.enablePostTradeAnalysis,
    shadowTestingEnabled: env.enableShadowStrategyTesting,
    autoConfigSuggestionsEnabled: env.enableAutoConfigSuggestions,
    autoConfigPromotionEnabled: env.enableAutoConfigPromotion,
    requireManualApprovalForPromotion: env.requireManualApprovalForConfigPromotion,
    strategyLearningIntervalMinutes: env.strategyLearningIntervalMinutes,
    minTradesForPostTradeStats: env.minTradesForPostTradeStats,
    minTradesForAutoSuggestion: env.minTradesForAutoSuggestion,
    minTradesForConfigPromotion: env.minTradesForConfigPromotion,
    minTradesForSetupLearning: env.minTradesForSetupLearning,
    minConfidenceForSuggestion: env.minConfidenceForSuggestion,
    minConfidenceForPromotion: env.minConfidenceForPromotion,
    maxConfigChangePercent: env.maxConfigChangePercent,
    learningWindows: env.learningWindows,
    shadowTestMinSignals: env.shadowTestMinSignals,
    shadowTestMinCompletedTrades: env.shadowTestMinCompletedTrades,
    maxPositionSizeLearnedUsd: env.maxPositionSizeLearnedUsd,
    allowLearningToChangePositionSize: env.allowLearningToChangePositionSize,
    allowLearningToDisableRiskGates: env.allowLearningToDisableRiskGates,
    postTradeLearningTelegram: env.postTradeLearningTelegram,
    dailyLearningSummaryTelegram: env.dailyLearningSummaryTelegram,
    minTradesForWalletFeedback: env.minTradesForWalletFeedback,
    walletReliabilityDecayRate: env.walletReliabilityDecayRate,
    walletReliabilityGainRate: env.walletReliabilityGainRate
  };
}
