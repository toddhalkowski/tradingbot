import { buySignalRepository } from "../../db/repositories/buySignalRepository.js";
import type { StrategySuggestionDraft, TradeOutcomeAnalysis } from "./types.js";
import { strategyRuntimeConfigService } from "./strategyRuntimeConfigService.js";
import { applySuggestionToRuntime, replayEntryDecision } from "./strategyDecisionReplayService.js";

function average(values: number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function median(values: number[]) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export const counterfactualSuggestionService = {
  async evaluate(suggestion: StrategySuggestionDraft, outcomes: TradeOutcomeAnalysis[]) {
    const runtime = await strategyRuntimeConfigService.resolve();
    let proposed;
    try {
      proposed = applySuggestionToRuntime({
        parameterName: suggestion.parameterName,
        suggestedValue: suggestion.suggestedValue,
        buyStrategy: runtime.buyStrategy,
        paperTrading: runtime.paperTrading
      });
    } catch {
      return { supported: false as const, reason: "NO_COMPLETE_COUNTERFACTUAL_REPLAY" };
    }
    const currentValues: Record<string, number> = {
      MIN_LIQUIDITY_USD: runtime.buyStrategy.minLiquidityUsd,
      MAX_PRICE_CHANGE_5M: runtime.buyStrategy.maxPriceChange5m,
      MIN_SMART_WALLET_BUYS_30M: runtime.buyStrategy.minSmartWalletBuys30m,
      MIN_BUY_SCORE: runtime.paperTrading.minBuyScore
    };
    const currentValue = currentValues[suggestion.parameterName];
    const suggestedValue = Number(suggestion.suggestedValue);
    const lowersMinimum = ["MIN_LIQUIDITY_USD", "MIN_SMART_WALLET_BUYS_30M", "MIN_BUY_SCORE"].includes(suggestion.parameterName) &&
      suggestedValue < currentValue;
    const raisesMaximum = suggestion.parameterName === "MAX_PRICE_CHANGE_5M" && suggestedValue > currentValue;
    if (lowersMinimum || raisesMaximum) {
      return {
        supported: false as const,
        reason: "PROSPECTIVE_SHADOW_REQUIRED_FOR_LOOSENING",
        prospectiveShadowRequired: true
      };
    }
    const rows = [];
    for (const outcome of outcomes) {
      if (!outcome.buySignalId) continue;
      const signal = await buySignalRepository.find(outcome.buySignalId);
      if (!signal?.decisionContextJson) continue;
      const active = replayEntryDecision({
        decisionContextJson: signal.decisionContextJson,
        buyStrategy: runtime.buyStrategy,
        paperTrading: runtime.paperTrading
      });
      const challenger = replayEntryDecision({
        decisionContextJson: signal.decisionContextJson,
        buyStrategy: proposed.buyStrategy,
        paperTrading: proposed.paperTrading
      });
      if (!active.complete || !challenger.complete || !active.paperEligible) continue;
      rows.push({
        actualReturn: outcome.finalReturnPercent,
        activeWouldBuy: active.paperEligible,
        challengerWouldBuy: challenger.paperEligible,
        challengerReturn: challenger.paperEligible ? outcome.finalReturnPercent : 0
      });
    }
    const activeReturns = rows.map((row) => row.actualReturn);
    const challengerReturns = rows.map((row) => row.challengerReturn);
    const affected = rows.filter((row) => row.activeWouldBuy !== row.challengerWouldBuy);
    const activeNet = activeReturns.reduce((sum, value) => sum + value, 0);
    const challengerNet = challengerReturns.reduce((sum, value) => sum + value, 0);
    const activeWorst = activeReturns.length ? Math.min(...activeReturns) : 0;
    const challengerWorst = challengerReturns.length ? Math.min(...challengerReturns) : 0;
    const evidencePassed =
      rows.length >= 25 &&
      affected.length >= 5 &&
      challengerNet > activeNet &&
      average(challengerReturns) > average(activeReturns) &&
      median(challengerReturns) >= median(activeReturns) &&
      challengerWorst >= activeWorst;
    return {
      supported: true as const,
      evidencePassed,
      identicalOpportunityCount: rows.length,
      affectedOpportunityCount: affected.length,
      activeNetReturnPercent: activeNet,
      challengerNetReturnPercent: challengerNet,
      netImprovementPercent: challengerNet - activeNet,
      activeExpectancyPercent: average(activeReturns),
      challengerExpectancyPercent: average(challengerReturns),
      activeMedianReturnPercent: median(activeReturns),
      challengerMedianReturnPercent: median(challengerReturns),
      activeWorstReturnPercent: activeWorst,
      challengerWorstReturnPercent: challengerWorst,
      challengerTradeCount: rows.filter((row) => row.challengerWouldBuy).length,
      tradeFrequencyChangePercent: rows.length
        ? (rows.filter((row) => row.challengerWouldBuy).length - rows.length) / rows.length * 100 : 0,
      strategyHash: runtime.strategyHash,
      replayVersion: "complete-entry-decision-context-v1"
    };
  }
};
