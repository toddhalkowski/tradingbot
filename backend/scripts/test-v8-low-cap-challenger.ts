import { fixturePair } from "./test-buy-fixtures.js";
import type { BuySignalEvaluation } from "../src/services/buyStrategy/types.js";
import type { MarketIntelligence } from "../src/services/buyStrategy/marketIntelligenceService.js";
import { evaluateV8EarlyMeme, V8_DECISION_SCHEMA_VERSION } from "../src/services/learning/v8LowCapChallengerService.js";
import { selectV8EarlyExitPlan, V8_EXIT_TEMPLATE_VALUES } from "../src/services/paperTrading/v8EarlyExitPlanService.js";
import { resolveLanePositionSize } from "../src/services/paperTrading/paperBuyExecutionService.js";
import { resolvePaperNotificationStrategyLabel } from "../src/services/paperTrading/paperTradeNotificationService.js";

function assert(value: unknown, message: string): asserts value { if (!value) throw new Error(message); }
const intelligence = {
  regime: "BREAKOUT", sampleCount: 4, priceTrendPercent: 6, volumeAcceleration: 1.15,
  volumeRetentionRatio: 0.86, buyPressureChange: 0.01, positiveBuyPressureObservations: 4,
  breakoutPersistenceObservations: 4, recentWindowSampleCount: 4, recentBreakoutObservations: 4,
  recentPositiveBuyPressureObservations: 4, recentLiquidityChangePercent: 3,
  recentObservationSpanMinutes: 9, confirmationObservationCount: 4, confirmationSpanMinutes: 9,
  recentVolumeRetentionRatio: 0.95, recentPriceChangePercent: 6, distanceFromRecentHighPercent: -2,
  priceAcceleration: 0.8, recentLiquidityChangePercent: 15, liquidityChangePercent: 15, buyPressure: 0.72, impliedAverageTradeUsd: 110,
  flowQuality: "healthy", marketBreadth: "risk_on", solRegime: "RISK_ON", solPriceChange5m: 1,
  solPriceChange1h: 2, memeMarketRegime: "RISK_ON", actualUniqueParticipants5m: null,
  trackedUniqueBuyers15m: 0, trackedUniqueSellers15m: 0, holderChange: null, holderFlow: "UNKNOWN",
  confidencePercent: 80, scoreAdjustment: 15, recognizedDynamicSetup: true
} satisfies MarketIntelligence;
const risk = { creatorRisk: "LOW", connectedWalletRisk: "LOW", rebuyBlockReason: null, recentLossCount24h: 0 } as const;

function evaluate(marketCap: number, liquidityUsd: number) {
  const pair = fixturePair({ marketCap, fdv: marketCap, liquidityUsd, buys5m: 160, sells5m: 60,
    priceChange5m: 8, volume5m: 15_000, observedAtMs: Date.now(),
    pairCreatedAt: new Date(Date.now() - 60 * 60_000) });
  const input = { pair, marketIntelligence: intelligence, setupType: "MARKET_BREAKOUT",
    risk, suggestedPositionUsd: 20 } as unknown as BuySignalEvaluation;
  return evaluateV8EarlyMeme(input);
}

assert(evaluate(40_000, 4_000).passed, "V8 must accept its exact lower bounds when its early-launch gates pass.");
assert(evaluate(100_000, 10_000).passed, "V8 must accept its exact upper bounds when its early-launch gates pass.");
assert(!evaluate(39_999, 10_000).passed, "V8 must reject market caps below $40k.");
assert(!evaluate(100_001, 20_000).passed, "V8 must reject every market cap above $100k.");
assert(!evaluate(80_000, 7_999).passed, "V8 must reject liquidity below 10% of market cap.");
assert(evaluate(80_000, 8_000).passed, "V8 must accept exactly 10% liquidity when all other gates pass.");
const compressedV8 = evaluateV8EarlyMeme({
  pair: fixturePair({ marketCap: 80_000, fdv: 80_000, liquidityUsd: 20_000, buys5m: 160, sells5m: 60,
    priceChange5m: 8, volume5m: 15_000, observedAtMs: Date.now(),
    pairCreatedAt: new Date(Date.now() - 60 * 60_000) }),
  marketIntelligence: { ...intelligence, recentObservationSpanMinutes: 3 },
  setupType: "MARKET_BREAKOUT", risk, suggestedPositionUsd: 20
} as unknown as BuySignalEvaluation);
assert(!compressedV8.passed && compressedV8.pendingReasons.includes("needs_minimum_confirmation_span"),
  "V8 must not treat four observations compressed into three minutes as persistent confirmation.");
assert(evaluate(80_000, 8_000).decisionSchemaVersion === V8_DECISION_SCHEMA_VERSION, "V8 must have a clean schema identity.");
const crashInput = { pair: fixturePair({ marketCap: 80_000, fdv: 80_000, liquidityUsd: 8_000,
  buys5m: 28, sells5m: 10, volume5m: 15_000, priceChange5m: -13, observedAtMs: Date.now(),
  pairCreatedAt: new Date(Date.now() - 60 * 60_000) }), marketIntelligence: intelligence,
  setupType: "EARLY_MOMENTUM", risk, suggestedPositionUsd: 5 } as unknown as BuySignalEvaluation;
assert(!evaluateV8EarlyMeme(crashInput).passed, "V8 must reject an active five-minute crash.");
const weakActivityInput = { ...crashInput,
  pair: fixturePair({ marketCap: 80_000, fdv: 80_000, liquidityUsd: 16_000,
    buys5m: 35, sells5m: 25, volume5m: 2_000, priceChange5m: 4, observedAtMs: Date.now(),
    pairCreatedAt: new Date(Date.now() - 60 * 60_000) }),
  marketIntelligence: { ...intelligence, buyPressure: 0.58, recentLiquidityChangePercent: 2,
    recentVolumeRetentionRatio: 0.80 }
} as unknown as BuySignalEvaluation;
assert(!evaluateV8EarlyMeme(weakActivityInput).passed &&
  evaluateV8EarlyMeme(weakActivityInput).failed.includes("independentlyQualifiedEntryProfile"),
"V8 must reject ordinary low-activity setups that produced most historical losses.");
const controlledInput = { ...weakActivityInput,
  pair: fixturePair({ marketCap: 80_000, fdv: 80_000, liquidityUsd: 20_000,
    buys5m: 90, sells5m: 60, volume5m: 5_000, priceChange5m: 6, observedAtMs: Date.now(),
    pairCreatedAt: new Date(Date.now() - 60 * 60_000) }),
  marketIntelligence: { ...intelligence, buyPressure: 0.60, recentLiquidityChangePercent: 2.5,
    recentVolumeRetentionRatio: 0.80, priceAcceleration: 8 }
} as unknown as BuySignalEvaluation;
const weakControlled = evaluateV8EarlyMeme(controlledInput);
assert(!weakControlled.passed,
  "V8 must reject weak-pressure acceleration that matched the losing V8-v6 cohort.");
const strongControlledInput = { ...controlledInput,
  marketIntelligence: { ...controlledInput.marketIntelligence, buyPressure: 0.74 }
} as unknown as BuySignalEvaluation;
const controlled = evaluateV8EarlyMeme(strongControlledInput);
assert(controlled.passed && controlled.entryProfile.profiles.CONTROLLED_ACCELERATION.passed,
  "Controlled acceleration must qualify independently when pressure is strong.");
const exploratoryInput = { ...controlledInput,
  pair: { ...controlledInput.pair, volume5m: 10_000 },
  marketIntelligence: { ...controlledInput.marketIntelligence, buyPressure: 0.74, recentVolumeRetentionRatio: 0.72 }
} as unknown as BuySignalEvaluation;
const exploratory = evaluateV8EarlyMeme(exploratoryInput);
assert(exploratory.passed && exploratory.entryProfile.selected === "EXPLORATORY_NEAR_MATCH" &&
  exploratory.execution.positionUsd === 5,
"An exceptional candidate missing exactly one profile condition must be eligible only for a $5 exploratory entry.");
const unsafeExploratory = evaluateV8EarlyMeme({ ...exploratoryInput,
  risk: { ...risk, duplicateIdentityRisk: true } } as unknown as BuySignalEvaluation);
assert(!unsafeExploratory.passed && unsafeExploratory.failed.includes("noDuplicateIdentityRisk"),
  "Exploratory near-matches must never bypass a clone or safety gate.");
const duplicateInput = { ...crashInput,
  pair: fixturePair({ marketCap: 80_000, fdv: 80_000, liquidityUsd: 8_000, buys5m: 28, sells5m: 10,
    volume5m: 15_000, priceChange5m: 8, observedAtMs: Date.now(), pairCreatedAt: new Date(Date.now() - 60 * 60_000) }),
  risk: { ...risk, duplicateIdentityRisk: true }
} as unknown as BuySignalEvaluation;
assert(!evaluateV8EarlyMeme(duplicateInput).passed, "V8 must reject a stronger older duplicate/clone identity.");
const recoveredCrashInput = { ...duplicateInput,
  risk: { ...risk, duplicateIdentityRisk: false },
  marketIntelligence: { ...intelligence, fullWindowWorstPriceChange5m: -39,
    fullWindowMaxLiquidityDrawdownPercent: -22, minutesSinceLastCrash: 3,
    crashRecoveryCooldownActive: true }
} as unknown as BuySignalEvaluation;
const recoveredCrash = evaluateV8EarlyMeme(recoveredCrashInput);
assert(!recoveredCrash.passed && recoveredCrash.failed.includes("fullWindowLiquidityStable") &&
  recoveredCrash.failed.includes("noCrashRecoveryCooldown"),
"V8 must not let one rebound candle erase a recent crash or full-window liquidity drawdown.");
const shadowOnlyInput = { ...duplicateInput, risk: { ...risk, duplicateIdentityRisk: false },
  pair: fixturePair({ marketCap: 80_000, fdv: 80_000, liquidityUsd: 11_000, buys5m: 28, sells5m: 10,
    volume5m: 6_000, priceChange5m: 8, observedAtMs: Date.now(), pairCreatedAt: new Date(Date.now() - 60 * 60_000) })
} as unknown as BuySignalEvaluation;
const shadowOnly = evaluateV8EarlyMeme(shadowOnlyInput);
assert(shadowOnly.collapseRiskShadow.flagged && shadowOnly.collapseRiskShadow.strategyInfluenceAllowed === false,
  "The combined young/thin/high-turnover collapse rule must remain recorded shadow evidence only.");
const plan = selectV8EarlyExitPlan({ pair: fixturePair({ marketCap: 80_000, fdv: 80_000, liquidityUsd: 8_000,
  priceChange5m: 5 }), intelligence, ownershipStatus: "UNKNOWN", positionUsd: 5,
  roundTripCostPercent: 5, launchStage: "HEALTHY_EARLY_TREND" });
assert(plan.templateName === "DEFENSIVE" && plan.tp1Multiple === 1.18 && plan.tp1SellPercent === 50,
  "Unknown thin-liquidity evidence must select the optimized defensive +18%/50% template.");
assert(plan.tp1SellPercent + plan.tp2SellPercent + plan.tp3SellPercent === 100,
  "The complete V8 position must be allocated across its exit targets.");
assert(V8_EXIT_TEMPLATE_VALUES.STANDARD.tp1Multiple === 1.25 &&
  V8_EXIT_TEMPLATE_VALUES.STANDARD.tp3Multiple === 1.70 &&
  V8_EXIT_TEMPLATE_VALUES.STRONG_TREND.tp3Multiple === 3,
"V8 must preserve meaningful +25%, +70%, and 3x upside in the standard and strong-trend plans.");
assert(plan.moonbagPercent === 0, "V8 must never retain an automatic moonbag.");
assert(resolveLanePositionSize({ lane: "V8", scoreSizedPosition: 15, suggestedPositionUsd: 5,
  minPositionUsd: 5, maxPositionUsd: 20 }) === 5, "V8 execution must enforce its $5 recommendation.");
assert(resolveLanePositionSize({ lane: "V8", scoreSizedPosition: 20, suggestedPositionUsd: 20,
  minPositionUsd: 5, maxPositionUsd: 20 }) === 20, "V8 execution must allow a fully qualified $20 recommendation.");
assert(resolvePaperNotificationStrategyLabel({ strategyLane: "V8" }) === "V8", "V8 notifications must identify V8.");
console.log("V8 low-cap challenger tests passed.");
