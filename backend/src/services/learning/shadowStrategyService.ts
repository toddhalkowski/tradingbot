import { getLearningConfig } from "../../config/learningConfig.js";
import { buySignalRepository } from "../../db/repositories/buySignalRepository.js";
import { shadowStrategyResultRepository } from "../../db/repositories/shadowStrategyResultRepository.js";
import { strategyConfigVersionRepository } from "../../db/repositories/strategyConfigVersionRepository.js";
import { strategyImprovementSuggestionRepository } from "../../db/repositories/strategyImprovementSuggestionRepository.js";
import { logger } from "../../utils/logger.js";

function setNestedConfig(configJson: Record<string, unknown>, parameterName: string, value: unknown) {
  const next = JSON.parse(JSON.stringify(configJson)) as Record<string, unknown>;
  const buyStrategy = { ...((next.buyStrategy as Record<string, unknown>) ?? {}) };
  const key = parameterName
    .toLowerCase()
    .replace(/^min_/, "min_")
    .replace(/_usd/g, "Usd")
    .replace(/_5m/g, "5m")
    .replace(/_1h/g, "1h")
    .replace(/_30m/g, "30m")
    .replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
  const aliases: Record<string, string> = {
    MIN_LIQUIDITY_USD: "minLiquidityUsd",
    MAX_PRICE_CHANGE_5M: "maxPriceChange5m",
    MIN_SMART_WALLET_BUYS_30M: "minSmartWalletBuys30m"
  };
  buyStrategy[aliases[parameterName] ?? key] = value;
  next.buyStrategy = buyStrategy;
  return next;
}

export const shadowStrategyService = {
  async startSuggestionShadowTest(suggestionId: string) {
    const learning = getLearningConfig();
    if (!learning.shadowTestingEnabled) throw new Error("Shadow strategy testing is disabled.");
    const suggestion = await strategyImprovementSuggestionRepository.find(suggestionId);
    if (!suggestion) throw new Error("Strategy suggestion not found.");
    const active = await strategyConfigVersionRepository.ensureActiveDefault();
    const shadowConfigJson = setNestedConfig(active.configJson, suggestion.parameterName, suggestion.suggestedValue);
    const shadow = await strategyConfigVersionRepository.createDraft({
      name: `Shadow ${suggestion.parameterName}`,
      description: suggestion.reason,
      configJson: shadowConfigJson,
      source: "learning_shadow",
      createdFromVersionId: active.id,
      createdReason: `Shadow test for suggestion ${suggestion.id}`,
      status: "SHADOW_TESTING"
    });
    await strategyImprovementSuggestionRepository.updateStatus(suggestion.id, "SHADOW_TESTING", "Shadow config created for paper-only comparison.", shadow.id);
    const signals = await buySignalRepository.list({ limit: learning.shadowTestMinSignals });
    const results = [];
    for (const signal of signals) {
      const activeWouldBuy = signal.recommendation === "BUY_NOW";
      const thresholdBump = suggestion.parameterName === "MIN_LIQUIDITY_USD" && signal.liquidityUsd !== null && Number(signal.liquidityUsd) < Number(suggestion.suggestedValue);
      const shadowWouldBuy = activeWouldBuy && !thresholdBump;
      results.push(await shadowStrategyResultRepository.create({
        activeConfigVersionId: active.id,
        shadowConfigVersionId: shadow.id,
        tokenAddress: signal.tokenAddress,
        pairAddress: signal.pairAddress,
        buySignalId: signal.id,
        activeDecision: signal.recommendation,
        shadowDecision: shadowWouldBuy ? signal.recommendation : "REJECTED_BY_SHADOW_FILTER",
        activeScore: signal.buyScore,
        shadowScore: thresholdBump ? Math.max(0, signal.buyScore - 15) : signal.buyScore,
        activeWouldBuy,
        shadowWouldBuy,
        estimatedDifferenceJson: {
          parameterName: suggestion.parameterName,
          paperOnly: true,
          note: "Shadow result does not create paper trades."
        }
      }));
    }
    logger.info("[SHADOW_STRATEGY_STARTED]", { suggestionId, shadowConfigVersionId: shadow.id, evaluatedSignals: results.length });
    return { suggestion, shadowConfig: shadow, results };
  },

  async listResults() {
    return shadowStrategyResultRepository.list(100);
  }
};
