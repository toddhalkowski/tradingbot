import { getLearningConfig } from "../../config/learningConfig.js";
import { buySignalRepository } from "../../db/repositories/buySignalRepository.js";
import { shadowStrategyResultRepository } from "../../db/repositories/shadowStrategyResultRepository.js";
import { strategyConfigVersionRepository } from "../../db/repositories/strategyConfigVersionRepository.js";
import { strategyImprovementSuggestionRepository } from "../../db/repositories/strategyImprovementSuggestionRepository.js";
import { logger } from "../../utils/logger.js";
import { strategyRuntimeConfigService } from "./strategyRuntimeConfigService.js";
import { applySuggestionToRuntime, replayEntryDecision } from "./strategyDecisionReplayService.js";

function setNestedConfig(configJson: Record<string, unknown>, parameterName: string, value: unknown) {
  const next = JSON.parse(JSON.stringify(configJson)) as Record<string, unknown>;
  const sellAliases: Record<string, string> = {
    TRAILING_STOP_ACTIVATION_PERCENT: "trailingStopActivationPercent",
    TRAILING_STOP_DISTANCE_PERCENT: "trailingStopDistancePercent"
  };
  if (sellAliases[parameterName]) {
    const runtimeOverrides = { ...((next.runtimeOverrides as Record<string, unknown>) ?? {}) };
    const paperTrading = { ...((runtimeOverrides.paperTrading as Record<string, unknown>) ?? {}) };
    paperTrading[sellAliases[parameterName]] = value;
    runtimeOverrides.paperTrading = paperTrading;
    next.runtimeOverrides = runtimeOverrides;
    return next;
  }
  const runtimeOverrides = { ...((next.runtimeOverrides as Record<string, unknown>) ?? {}) };
  const buyStrategy = { ...((runtimeOverrides.buyStrategy as Record<string, unknown>) ?? {}) };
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
  runtimeOverrides.buyStrategy = buyStrategy;
  next.runtimeOverrides = runtimeOverrides;
  return next;
}

export const shadowStrategyService = {
  async startSuggestionShadowTest(suggestionId: string) {
    const learning = getLearningConfig();
    if (!learning.shadowTestingEnabled) throw new Error("Shadow strategy testing is disabled.");
    const suggestion = await strategyImprovementSuggestionRepository.find(suggestionId);
    if (!suggestion) throw new Error("Strategy suggestion not found.");
    const active = await strategyConfigVersionRepository.ensureActiveDefault();
    const runtime = await strategyRuntimeConfigService.resolve();
    const replayRuntime = applySuggestionToRuntime({
      parameterName: suggestion.parameterName,
      suggestedValue: suggestion.suggestedValue,
      buyStrategy: runtime.buyStrategy,
      paperTrading: runtime.paperTrading
    });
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
      const activeReplay = replayEntryDecision({
        decisionContextJson: signal.decisionContextJson,
        buyStrategy: runtime.buyStrategy,
        paperTrading: runtime.paperTrading
      });
      const shadowReplay = replayEntryDecision({
        decisionContextJson: signal.decisionContextJson,
        buyStrategy: replayRuntime.buyStrategy,
        paperTrading: replayRuntime.paperTrading
      });
      if (!activeReplay.complete || !shadowReplay.complete) continue;
      const activeWouldBuy = activeReplay.paperEligible;
      const shadowWouldBuy = shadowReplay.paperEligible;
      results.push(await shadowStrategyResultRepository.create({
        activeConfigVersionId: active.id,
        shadowConfigVersionId: shadow.id,
        tokenAddress: signal.tokenAddress,
        pairAddress: signal.pairAddress,
        buySignalId: signal.id,
        activeDecision: activeWouldBuy ? "BUY" : "REJECT_BY_REPLAY",
        shadowDecision: shadowWouldBuy ? "BUY" : "REJECT_BY_REPLAY",
        activeScore: activeReplay.buyScore,
        shadowScore: shadowReplay.buyScore,
        activeWouldBuy,
        shadowWouldBuy,
        estimatedDifferenceJson: {
          parameterName: suggestion.parameterName,
          paperOnly: true,
          replayVersion: "complete-entry-decision-context-v1",
          activeReplay,
          shadowReplay,
          activeStrategyHash: runtime.strategyHash,
          note: "Both decisions were replayed from the identical persisted entry context; no paper trade was created."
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
