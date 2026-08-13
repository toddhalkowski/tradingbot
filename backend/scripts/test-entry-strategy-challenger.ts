import {
  evaluateEntryChallengerPromotion,
  evaluatePersistentBreakoutV4
} from "../src/services/learning/entryStrategyChallengerService.js";
import { fixturePair } from "./test-buy-fixtures.js";
import type { MarketIntelligence } from "../src/services/buyStrategy/marketIntelligenceService.js";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const intelligence: MarketIntelligence = {
  regime: "BREAKOUT",
  sampleCount: 4,
  priceTrendPercent: 5,
  volumeAcceleration: 1.3,
  volumeRetentionRatio: 0.85,
  buyPressureChange: 0.02,
  positiveBuyPressureObservations: 4,
  breakoutPersistenceObservations: 4,
  priceAcceleration: 1,
  liquidityChangePercent: 3,
  buyPressure: 0.68,
  impliedAverageTradeUsd: 100,
  flowQuality: "healthy",
  marketBreadth: "risk_on",
  solRegime: "RISK_ON",
  solPriceChange5m: 1,
  solPriceChange1h: 2,
  memeMarketRegime: "RISK_ON",
  actualUniqueParticipants5m: 18,
  trackedUniqueBuyers15m: 0,
  trackedUniqueSellers15m: 0,
  holderChange: 2,
  holderFlow: "GROWING",
  confidencePercent: 75,
  scoreAdjustment: 15,
  recognizedDynamicSetup: true
};

const pair = fixturePair({ buys5m: 25, sells5m: 10, priceChange5m: 8 });
const verifiedRisk = {
  creatorRisk: "LOW",
  connectedWalletRisk: "LOW",
  rebuyBlockReason: null,
  recentLossCount24h: 0
} as const;
assert(evaluatePersistentBreakoutV4({
  pair,
  intelligence,
  setupType: "MARKET_BREAKOUT",
  risk: verifiedRisk as never,
  requestedPositionUsd: 20
}).passed, "Expected a persistent, cost-aware breakout to pass.");
const providerOptionalEvaluation = evaluatePersistentBreakoutV4({
    pair,
    intelligence: {
      ...intelligence,
      solRegime: "NEUTRAL",
      actualUniqueParticipants5m: null,
      buyPressure: 0.66,
      positiveBuyPressureObservations: 4
    },
    setupType: "MARKET_BREAKOUT",
    risk: verifiedRisk as never,
    requestedPositionUsd: 20
  });
assert(
  providerOptionalEvaluation.passed,
  "A strong multi-snapshot breakout should remain eligible when optional participant data is unavailable."
);
assert(
  providerOptionalEvaluation.participantEvidenceMode === "DEX_FOUR_SNAPSHOT_FALLBACK" &&
    providerOptionalEvaluation.reportingFlags.participantDataUnavailable,
  "Unavailable participant evidence must be reported while the stronger DEX fallback remains eligible."
);
const unknownRegimeEvaluation = evaluatePersistentBreakoutV4({
  pair,
  intelligence: {
    ...intelligence,
    solRegime: "UNKNOWN",
    memeMarketRegime: "UNKNOWN"
  },
  setupType: "MARKET_BREAKOUT",
  risk: verifiedRisk as never
});
assert(
  unknownRegimeEvaluation.passed && unknownRegimeEvaluation.regimeEvidenceMode === "TOKEN_LOCAL_FALLBACK",
  "Unavailable global regime data must not masquerade as a measured risk-off rejection."
);
const incompleteTimelineEvaluation = evaluatePersistentBreakoutV4({
  pair,
  intelligence: {
    ...intelligence,
    volumeAcceleration: null,
    volumeRetentionRatio: null
  },
  setupType: "MARKET_BREAKOUT",
  risk: verifiedRisk as never
});
assert(
  incompleteTimelineEvaluation.evaluationStatus === "UNEVALUABLE" &&
    incompleteTimelineEvaluation.failed.length === 0,
  "Missing rolling measurements must be unevaluable rather than rejected."
);
assert(
  !("netEdgeAfterCosts" in incompleteTimelineEvaluation.checks) &&
    incompleteTimelineEvaluation.netEdgeDiagnostic.hardGate === false,
  "The uncalibrated projected-edge estimate must remain diagnostic-only."
);
const weakPressureEvaluation = evaluatePersistentBreakoutV4({
  pair,
  intelligence: {
    ...intelligence,
    actualUniqueParticipants5m: null,
    buyPressure: 0.57,
    buyPressureChange: -0.08,
    positiveBuyPressureObservations: 2
  },
  setupType: "MARKET_BREAKOUT",
  risk: verifiedRisk as never
});
assert(
  weakPressureEvaluation.failed.includes("weakDexBuyPressure") &&
    weakPressureEvaluation.failed.includes("buyPressureDeteriorating") &&
    weakPressureEvaluation.failed.includes("insufficientPressurePersistence"),
  "Buyer-pressure failures must be reported separately instead of under one broad rule."
);
assert(
  !evaluatePersistentBreakoutV4({
    pair,
    intelligence: {
      ...intelligence,
      solRegime: "RISK_OFF",
      actualUniqueParticipants5m: null,
      buyPressure: 0.66,
      positiveBuyPressureObservations: 4
    },
    setupType: "MARKET_BREAKOUT",
    risk: verifiedRisk as never
  }).passed,
  "A risk-off SOL regime must remain a hard rejection."
);
assert(
  !evaluatePersistentBreakoutV4({
    pair,
    intelligence: {
      ...intelligence,
      liquidityChangePercent: -5,
      volumeAcceleration: 0.7,
      volumeRetentionRatio: 0.4
    },
    setupType: "MARKET_BREAKOUT",
    risk: verifiedRisk as never
  }).passed,
  "Expected fading volume and liquidity to reject the challenger entry."
);
assert(
  !evaluatePersistentBreakoutV4({
    pair,
    intelligence,
    setupType: "STABILIZED_RECOVERY",
    risk: verifiedRisk as never
  }).passed,
  "Stabilized recovery must remain shadow-rejected."
);

const activeOutcomes = Array.from({ length: 30 }, (_, index) => ({
  finalReturnPercent: index % 3 === 0 ? 8 : -6,
  maxDrawdownPercent: index === 0 ? -24 : -10
}));
const strongChallenger = Array.from({ length: 25 }, (_, index) => ({
  finalReturnPercent: index % 3 === 0 ? -3 : 8,
  maxDrawdownPercent: index === 0 ? -12 : -5
}));
assert(
  evaluateEntryChallengerPromotion(activeOutcomes, strongChallenger).localRequirementsPassed,
  "A sufficiently sampled challenger with positive expectancy, improved median, and smaller drawdown should reach manual review."
);
assert(
  !evaluateEntryChallengerPromotion(activeOutcomes, strongChallenger.slice(0, 24)).localRequirementsPassed,
  "A challenger must not be promotable before 25 comparable outcomes."
);
assert(
  !evaluateEntryChallengerPromotion(
    activeOutcomes,
    Array.from({ length: 25 }, () => ({ finalReturnPercent: -2, maxDrawdownPercent: -8 }))
  ).localRequirementsPassed,
  "A negative-expectancy challenger must not be promotable."
);

console.log("Entry strategy challenger checks passed.");
