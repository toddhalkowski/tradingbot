import { getBuyStrategyConfig } from "../../config/buyStrategyConfig.js";
import { getPaperTradingConfig } from "../../config/paperTradingConfig.js";
import { getLearningConfig } from "../../config/learningConfig.js";
import { strategyImprovementSuggestionRepository } from "../../db/repositories/strategyImprovementSuggestionRepository.js";
import { logger } from "../../utils/logger.js";
import { strategyPromotionGuard } from "./strategyPromotionGuard.js";
import type { StrategySuggestionDraft, TradeOutcomeAnalysis } from "./types.js";
import { counterfactualSuggestionService } from "./counterfactualSuggestionService.js";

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
    const paperConfig = getPaperTradingConfig();
    const lowLiquidity = outcomes.filter((item) => item.wasLiquidityTooLow);
    const stopped = outcomes.filter((item) => item.didStopOut || item.didEmergencyExit || item.didLiquidityCollapse);
    const overextended = outcomes.filter((item) => item.wasEntryOverextended);
    const suggestions: StrategySuggestionDraft[] = [];
    const lateExits = outcomes.filter((item) => item.wasExitTooLate);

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

    if (lateExits.length >= 8 && rate(lateExits.length, outcomes.length) > 30) {
      const suggestedValue = Math.max(8, Math.round(paperConfig.trailingStopDistancePercent * 0.8));
      suggestions.push({
        suggestionType: "ADAPTIVE_EXIT",
        parameterName: "TRAILING_STOP_DISTANCE_PERCENT",
        currentValue: paperConfig.trailingStopDistancePercent,
        suggestedValue,
        reason: `${lateExits.length} paper trades surrendered most of a meaningful peak gain before exit.`,
        supportingData: {
          lateExitTrades: lateExits.length,
          lateExitRate: rate(lateExits.length, outcomes.length),
          averagePeakGainPercent: avg(lateExits.map((item) => item.maxGainPercent)),
          averageFinalReturnPercent: avg(lateExits.map((item) => item.finalReturnPercent)),
          paperOnly: true,
          requiresShadowComparison: true
        },
        affectedMetric: "profit_capture_rate",
        confidenceScore: Math.min(90, 55 + lateExits.length),
        sampleSize: outcomes.length,
        expectedImpact: "Retain more open profit when momentum reverses; may also exit some recoverable pullbacks.",
        riskLevel: "medium"
      });
    }

    return suggestions.filter((suggestion) => strategyPromotionGuard.validateSuggestion(suggestion).allowed);
  },

  async createSafeSuggestions(strategyConfigVersionId: string | null, outcomes: TradeOutcomeAnalysis[]) {
    const suggestions = this.generate(outcomes);
    const saved = [];
    for (const suggestion of suggestions) {
      const counterfactual = await counterfactualSuggestionService.evaluate(suggestion, outcomes);
      if (!counterfactual.supported || !counterfactual.evidencePassed) {
        logger.info("[STRATEGY_SUGGESTION_COUNTERFACTUAL_REJECTED]", {
          parameterName: suggestion.parameterName,
          reason: counterfactual.supported ? "INSUFFICIENT_NET_IMPROVEMENT" : counterfactual.reason
        });
        continue;
      }
      const existing = await strategyImprovementSuggestionRepository.list("DRAFT", 200);
      if (existing.some((item) => item.parameterName === suggestion.parameterName && item.status === "DRAFT")) continue;
      const created = await strategyImprovementSuggestionRepository.create(strategyConfigVersionId, {
        ...suggestion,
        supportingData: { ...suggestion.supportingData, counterfactual },
        confidenceScore: Math.min(95, Math.max(
          suggestion.confidenceScore,
          60 + Math.min(25, counterfactual.affectedOpportunityCount)
        )),
        expectedImpact: `${suggestion.expectedImpact} Counterfactual replay improved net return by ${counterfactual.netImprovementPercent.toFixed(2)} percentage points across an identical opportunity stream.`
      });
      logger.info("[STRATEGY_SUGGESTION_CREATED]", { parameterName: suggestion.parameterName, confidence: suggestion.confidenceScore });
      saved.push(created);
    }
    return saved;
  }
};
