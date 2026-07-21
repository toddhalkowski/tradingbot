import { getBuyStrategyConfig } from "../../config/buyStrategyConfig.js";
import { getLearningConfig } from "../../config/learningConfig.js";
import { strategyImprovementSuggestionRepository } from "../../db/repositories/strategyImprovementSuggestionRepository.js";
import { logger } from "../../utils/logger.js";
import { strategyPromotionGuard } from "./strategyPromotionGuard.js";
import type { StrategySuggestionDraft, TradeOutcomeAnalysis } from "./types.js";

function avg(values: number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function rate(count: number, total: number) {
  return total ? (count / total) * 100 : 0;
}

export const strategySuggestionService = {
  generate(outcomes: TradeOutcomeAnalysis[]): StrategySuggestionDraft[] {
    const learning = getLearningConfig();
    if (outcomes.length < learning.minTradesForAutoSuggestion) return [];
    const buyConfig = getBuyStrategyConfig();
    const lowLiquidity = outcomes.filter((item) => item.wasLiquidityTooLow);
    const stopped = outcomes.filter((item) => item.didStopOut || item.didEmergencyExit || item.didLiquidityCollapse);
    const overextended = outcomes.filter((item) => item.wasEntryOverextended);
    const suggestions: StrategySuggestionDraft[] = [];

    if (lowLiquidity.length >= 5 && rate(lowLiquidity.filter((item) => item.didStopOut || item.didLiquidityCollapse).length, lowLiquidity.length) > 35) {
      const suggestedValue = Math.min(Math.round(buyConfig.minLiquidityUsd * 1.25), buyConfig.minLiquidityUsd + 10_000);
      suggestions.push({
        suggestionType: "RISK_FILTER",
        parameterName: "MIN_LIQUIDITY_USD",
        currentValue: buyConfig.minLiquidityUsd,
        suggestedValue,
        reason: `Low-liquidity entries have a ${rate(lowLiquidity.filter((item) => item.didStopOut || item.didLiquidityCollapse).length, lowLiquidity.length).toFixed(1)}% stop/emergency rate.`,
        supportingData: {
          lowLiquidityTrades: lowLiquidity.length,
          averageReturnPercent: avg(lowLiquidity.map((item) => item.finalReturnPercent)),
          stopOrEmergencyRate: rate(lowLiquidity.filter((item) => item.didStopOut || item.didLiquidityCollapse).length, lowLiquidity.length)
        },
        affectedMetric: "stop_loss_rate",
        confidenceScore: Math.min(90, 55 + lowLiquidity.length),
        sampleSize: outcomes.length,
        expectedImpact: "Reduce weak liquidity false positives and emergency exits.",
        riskLevel: "low"
      });
    }

    if (overextended.length >= 5 && rate(overextended.filter((item) => item.finalReturnPercent < 0).length, overextended.length) > 45) {
      const suggestedValue = Math.max(20, Math.round(buyConfig.maxPriceChange5m * 0.85));
      suggestions.push({
        suggestionType: "ENTRY_FILTER",
        parameterName: "MAX_PRICE_CHANGE_5M",
        currentValue: buyConfig.maxPriceChange5m,
        suggestedValue,
        reason: "Recent overextended entries had weak follow-through in paper results.",
        supportingData: {
          overextendedTrades: overextended.length,
          losingRate: rate(overextended.filter((item) => item.finalReturnPercent < 0).length, overextended.length),
          averageReturnPercent: avg(overextended.map((item) => item.finalReturnPercent))
        },
        affectedMetric: "false_positive_rate",
        confidenceScore: Math.min(88, 55 + overextended.length),
        sampleSize: outcomes.length,
        expectedImpact: "Avoid chasing sharp short-term spikes after the best entry window has passed.",
        riskLevel: "low"
      });
    }

    if (stopped.length >= 8 && rate(stopped.length, outcomes.length) > 40) {
      suggestions.push({
        suggestionType: "SMART_WALLET_CONFIRMATION",
        parameterName: "MIN_SMART_WALLET_BUYS_30M",
        currentValue: buyConfig.minSmartWalletBuys30m,
        suggestedValue: buyConfig.minSmartWalletBuys30m + 1,
        reason: "Paper trades are stopping out too often; stronger smart-wallet confirmation may improve signal quality.",
        supportingData: {
          stoppedTrades: stopped.length,
          stopOrEmergencyRate: rate(stopped.length, outcomes.length),
          averageStoppedReturn: avg(stopped.map((item) => item.finalReturnPercent))
        },
        affectedMetric: "stop_loss_rate",
        confidenceScore: Math.min(85, 50 + stopped.length),
        sampleSize: outcomes.length,
        expectedImpact: "Fewer low-confirmation entries; may reduce trade frequency.",
        riskLevel: "medium"
      });
    }

    return suggestions.filter((suggestion) => strategyPromotionGuard.validateSuggestion(suggestion).allowed);
  },

  async createSafeSuggestions(strategyConfigVersionId: string | null, outcomes: TradeOutcomeAnalysis[]) {
    const suggestions = this.generate(outcomes);
    const saved = [];
    for (const suggestion of suggestions) {
      const existing = await strategyImprovementSuggestionRepository.list("DRAFT", 200);
      if (existing.some((item) => item.parameterName === suggestion.parameterName && item.status === "DRAFT")) continue;
      const created = await strategyImprovementSuggestionRepository.create(strategyConfigVersionId, suggestion);
      logger.info("[STRATEGY_SUGGESTION_CREATED]", { parameterName: suggestion.parameterName, confidence: suggestion.confidenceScore });
      saved.push(created);
    }
    return saved;
  }
};
