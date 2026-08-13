import type { BuyStrategyConfig } from "../../config/buyStrategyConfig.js";
import type { PaperTradingConfig } from "../../config/paperTradingConfig.js";
import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";
import { evaluateHardGates } from "../buyStrategy/buySignalGateService.js";
import { scoreBuySignal } from "../buyStrategy/buySignalScoringService.js";
import { classifyBuySetup } from "../buyStrategy/buySetupClassifier.js";
import type { BuyRiskState, SmartWalletConfirmation } from "../buyStrategy/types.js";
import type { NarrativeConfirmation } from "../buyStrategy/narrativeConfirmationService.js";
import type { MarketIntelligence } from "../buyStrategy/marketIntelligenceService.js";

type ReplayContext = {
  pair: NormalizedDexPair;
  smartWallet: SmartWalletConfirmation;
  narrative: NarrativeConfirmation;
  risk: BuyRiskState;
  marketIntelligence: MarketIntelligence;
};

export function applySuggestionToRuntime(input: {
  parameterName: string;
  suggestedValue: unknown;
  buyStrategy: BuyStrategyConfig;
  paperTrading: PaperTradingConfig;
}) {
  const buyStrategy = { ...input.buyStrategy };
  const paperTrading = { ...input.paperTrading };
  const value = Number(input.suggestedValue);
  if (!Number.isFinite(value)) throw new Error("Strategy replay requires a finite numeric suggestion.");
  const buyKeys: Record<string, keyof BuyStrategyConfig> = {
    MIN_LIQUIDITY_USD: "minLiquidityUsd",
    MAX_PRICE_CHANGE_5M: "maxPriceChange5m",
    MIN_SMART_WALLET_BUYS_30M: "minSmartWalletBuys30m"
  };
  const paperKeys: Record<string, keyof PaperTradingConfig> = {
    MIN_BUY_SCORE: "minBuyScore"
  };
  const buyKey = buyKeys[input.parameterName];
  const paperKey = paperKeys[input.parameterName];
  if (buyKey) (buyStrategy as unknown as Record<string, unknown>)[buyKey] = value;
  else if (paperKey) (paperTrading as unknown as Record<string, unknown>)[paperKey] = value;
  else throw new Error(`No complete entry-decision replay exists for ${input.parameterName}.`);
  return { buyStrategy, paperTrading };
}

function replayContext(value: unknown): ReplayContext | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (!raw.pair || !raw.smartWallet || !raw.narrative || !raw.risk || !raw.marketIntelligence) return null;
  return raw as unknown as ReplayContext;
}

export function replayEntryDecision(input: {
  decisionContextJson: unknown;
  buyStrategy: BuyStrategyConfig;
  paperTrading: PaperTradingConfig;
}) {
  const context = replayContext(input.decisionContextJson);
  if (!context) return { complete: false as const, reason: "INCOMPLETE_DECISION_CONTEXT" };
  const hardGates = evaluateHardGates({
    pair: context.pair,
    config: input.buyStrategy,
    smartWallet: context.smartWallet,
    narrative: context.narrative,
    risk: context.risk,
    intelligence: context.marketIntelligence
  });
  const setupType = classifyBuySetup(
    context.pair,
    context.smartWallet,
    input.buyStrategy,
    context.marketIntelligence
  );
  const score = scoreBuySignal(
    context.pair,
    context.smartWallet,
    input.buyStrategy,
    context.marketIntelligence,
    context.narrative
  );
  const hasSmartWalletConfirmation = context.smartWallet.confirmationLevel !== "none";
  const decisionPassed = hardGates.passed && setupType !== "NONE";
  const paperEligible = decisionPassed &&
    score.buyScore >= input.paperTrading.minBuyScore &&
    context.marketIntelligence.confidencePercent >= 55 &&
    (!input.paperTrading.requireSmartWalletConfirmation || hasSmartWalletConfirmation);
  return {
    complete: true as const,
    paperEligible,
    decisionPassed,
    setupType,
    buyScore: score.buyScore,
    failedReasons: hardGates.reasons.filter((reason) => reason.severity === "critical").map((reason) => reason.reasonType)
  };
}
