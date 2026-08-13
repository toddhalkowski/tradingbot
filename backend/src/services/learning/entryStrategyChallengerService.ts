import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";
import { shadowStrategyResultRepository } from "../../db/repositories/shadowStrategyResultRepository.js";
import { strategyConfigVersionRepository } from "../../db/repositories/strategyConfigVersionRepository.js";
import type { MarketIntelligence } from "../buyStrategy/marketIntelligenceService.js";
import type { BuyRiskState, BuySetupType } from "../buyStrategy/types.js";

const RELEASE_KEY = "persistent-breakout-v4-shadow-2026-07-30";
const DECISION_SCHEMA_VERSION = "v4-measured-data-lifecycle-v2";
const MIN_COMPARABLE_TRADES = 25;
const MIN_COMPARABLE_TRADES_PER_REGIME = 10;

type ComparableOutcome = {
  finalReturnPercent: number;
  maxDrawdownPercent: number;
  executionCostPercent?: number;
  regime?: string;
};

function comparisonRegime(result: { estimatedDifference?: Record<string, unknown> | null }) {
  return [
    result.estimatedDifference?.solRegime ?? "UNKNOWN",
    result.estimatedDifference?.memeMarketRegime ?? "UNKNOWN",
    result.estimatedDifference?.tokenRegime ?? "UNKNOWN"
  ].join(":");
}

function decisionSchemaVersion(result: { estimatedDifference?: Record<string, unknown> | null }) {
  const evaluation = result.estimatedDifference?.evaluation as Record<string, unknown> | undefined;
  return typeof evaluation?.decisionSchemaVersion === "string"
    ? evaluation.decisionSchemaVersion : "v4-original-legacy";
}

function median(values: number[]) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function average(values: number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

export function evaluateEntryChallengerPromotion(
  activeOutcomes: ComparableOutcome[],
  challengerOutcomes: ComparableOutcome[]
) {
  const metrics = (cohort: ComparableOutcome[]) => {
    const returns = cohort.map((outcome) => outcome.finalReturnPercent);
    const drawdowns = cohort.map((outcome) => outcome.maxDrawdownPercent);
    return {
      count: cohort.length,
      expectancyPercent: average(returns),
      netProfitPercent: returns.reduce((sum, value) => sum + value, 0),
      executionCostPercent: cohort.reduce((sum, outcome) => sum + (outcome.executionCostPercent ?? 0), 0),
      medianReturnPercent: median(returns),
      worstDrawdownPercent: drawdowns.length ? Math.min(...drawdowns) : 0,
      winRatePercent: cohort.length
        ? returns.filter((value) => value > 0).length / cohort.length * 100
        : 0
    };
  };
  const activeMetrics = metrics(activeOutcomes);
  const challengerMetrics = metrics(challengerOutcomes);
  const requirements = {
    enoughComparableTrades: challengerMetrics.count >= MIN_COMPARABLE_TRADES,
    positiveNetExpectancyAfterCosts: challengerMetrics.expectancyPercent > 0,
    higherNetProfitAfterCosts: challengerMetrics.netProfitPercent > activeMetrics.netProfitPercent,
    improvedMedianReturn: challengerMetrics.medianReturnPercent > activeMetrics.medianReturnPercent,
    smallerWorstDrawdown: challengerMetrics.worstDrawdownPercent > activeMetrics.worstDrawdownPercent
  };
  return {
    activeMetrics,
    challengerMetrics,
    requirements,
    localRequirementsPassed: Object.values(requirements).every(Boolean)
  };
}

function estimateRoundTripExecution(input: {
  pair: NormalizedDexPair;
  requestedPositionUsd: number;
}) {
  const liquidityUsd = Math.max(input.pair.liquidityUsd ?? 0, 1);
  const liquidityAdjustedPositionUsd = Math.max(
    5,
    Math.min(20, input.requestedPositionUsd, liquidityUsd * 0.0005)
  );
  const oneWayImpactPercent = liquidityAdjustedPositionUsd / Math.max(liquidityUsd / 2, 1) * 100;
  const volatilityPercent = Math.min(8, Math.abs(input.pair.priceChange5m) * 0.07);
  const fixedNetworkPercent = 0.02 / liquidityAdjustedPositionUsd * 100;
  const roundTripCostPercent =
    2.2 +
    oneWayImpactPercent * 3 +
    volatilityPercent +
    fixedNetworkPercent;
  return {
    liquidityAdjustedPositionUsd,
    roundTripCostPercent,
    costWithinLimit: roundTripCostPercent <= 8,
    realisticExitLiquidity: liquidityUsd >= Math.max(10_000, liquidityAdjustedPositionUsd * 1_000),
    quoteFresh: (input.pair.observedAtMs ?? Date.now()) >= Date.now() - 30_000
  };
}

export function evaluatePersistentBreakoutV4(input: {
  pair: NormalizedDexPair;
  intelligence: MarketIntelligence;
  setupType: BuySetupType;
  risk?: BuyRiskState;
  requestedPositionUsd?: number | null;
}) {
  const { pair, intelligence, setupType, risk } = input;
  const uniqueBuyerRatio = intelligence.actualUniqueParticipants5m === null
    ? null
    : intelligence.actualUniqueParticipants5m / Math.max(pair.buys5m + pair.sells5m, 1);
  const execution = estimateRoundTripExecution({
    pair,
    requestedPositionUsd: input.requestedPositionUsd ?? 5
  });
  const marketCap = pair.marketCap ?? pair.fdv ?? 0;
  const marketCapBandPoints = marketCap >= 100_000 && marketCap <= 750_000
    ? 8
    : marketCap >= 75_000 && marketCap <= 1_500_000 ? 3 : -12;
  const persistencePoints = Math.min(24, intelligence.breakoutPersistenceObservations * 6);
  // On-chain participant breadth improves confidence when available, but provider
  // availability must not make the shadow strategy impossible to evaluate.
  const breadthPoints = uniqueBuyerRatio === null ? 0 : Math.min(14, uniqueBuyerRatio * 30);
  const liquidityPoints = Math.max(-12, Math.min(12, (intelligence.liquidityChangePercent ?? -12) * 0.8 + 5));
  const volumePoints = Math.max(-14, Math.min(14,
    ((intelligence.volumeRetentionRatio ?? 0) - 0.5) * 24 +
    Math.min(intelligence.volumeAcceleration ?? 0, 1.8) * 3
  ));
  const regimePoints =
    intelligence.solRegime === "RISK_ON" && intelligence.memeMarketRegime === "RISK_ON" ? 10 :
      intelligence.solRegime !== "RISK_OFF" && intelligence.memeMarketRegime !== "RISK_OFF" ? 3 : -15;
  const recentTokenPoints = risk?.recentLossCount24h ? -15 * risk.recentLossCount24h : 5;
  const pressurePoints = Math.max(-10, Math.min(14,
    (intelligence.buyPressure - 0.5) * 35 +
    intelligence.positiveBuyPressureObservations * 2
  ));
  const v4Score = Math.max(0, Math.min(100, Math.round(
    25 + persistencePoints + breadthPoints + liquidityPoints + volumePoints +
    regimePoints + recentTokenPoints + pressurePoints + marketCapBandPoints -
    execution.roundTripCostPercent * 1.5
  )));
  const projectedGrossEdgePercent = Math.max(0,
    persistencePoints * 0.45 +
    breadthPoints * 0.25 +
    pressurePoints * 0.25 +
    volumePoints * 0.25 +
    regimePoints * 0.2
  );
  const projectedNetEdgePercent = projectedGrossEdgePercent - execution.roundTripCostPercent;
  const participantDataAvailable = uniqueBuyerRatio !== null;
  const fourSnapshotsAvailable = intelligence.sampleCount >= 4;
  const liquidityTrendAvailable = intelligence.liquidityChangePercent !== null;
  const volumeTrendAvailable = intelligence.volumeRetentionRatio !== null &&
    intelligence.volumeAcceleration !== null;
  const pressureTrendAvailable = intelligence.buyPressureChange !== null;
  const priceAccelerationAvailable = intelligence.priceAcceleration !== null;
  const minimumBuyPressure = participantDataAvailable ? 0.58 : 0.62;
  const minimumPressureObservations = participantDataAvailable ? 3 : 4;
  const checks = {
    breakoutOnly: setupType === "MARKET_BREAKOUT",
    persistentBreakout: !fourSnapshotsAvailable || intelligence.breakoutPersistenceObservations >= 3,
    stableLiquidity: !liquidityTrendAvailable || (intelligence.liquidityChangePercent ?? 0) >= 0,
    volumeNotFading: !volumeTrendAvailable || (
      (intelligence.volumeRetentionRatio ?? 0) >= 0.6 &&
      (intelligence.volumeAcceleration ?? 0) >= 0.8
    ),
    dexBuyPressureHealthy:
      intelligence.flowQuality === "healthy" &&
      intelligence.buyPressure >= minimumBuyPressure,
    buyPressureStable: !pressureTrendAvailable || (intelligence.buyPressureChange ?? 0) >= -0.04,
    buyPressurePersistent:
      intelligence.positiveBuyPressureObservations >= minimumPressureObservations,
    verifiedBuyerBreadth:
      !participantDataAvailable || uniqueBuyerRatio >= 0.35,
    noSharpPriceDeceleration: !priceAccelerationAvailable || (intelligence.priceAcceleration ?? 0) >= -4,
    holderBaseNotShrinking: intelligence.holderFlow !== "SHRINKING",
    ownershipRiskPassed:
      risk?.creatorRisk !== "HIGH" &&
      risk?.connectedWalletRisk !== "HIGH",
    noRecentTokenDeterioration:
      risk?.rebuyBlockReason === null &&
      risk.recentLossCount24h === 0,
    // Missing global context is neutral evidence. Only an explicitly measured
    // risk-off regime can reject an otherwise verified token-local breakout.
    supportiveMarket:
      intelligence.solRegime !== "RISK_OFF" &&
      intelligence.memeMarketRegime !== "RISK_OFF",
    priceNotLateOrExhausted: pair.priceChange5m >= 2 && pair.priceChange5m <= 35,
    notActivelyCrashing: pair.priceChange5m > -12,
    freshQuote: execution.quoteFresh,
    costWithinLimit: execution.costWithinLimit,
    realisticExitLiquidity: execution.realisticExitLiquidity,
    recalibratedScorePassed: v4Score >= 60
  };
  const pendingReasons = [
    !fourSnapshotsAvailable ? "awaitingFourSnapshots" : null,
    !liquidityTrendAvailable ? "liquidityTrendUnavailable" : null,
    !volumeTrendAvailable ? "volumeTrendUnavailable" : null,
    !pressureTrendAvailable ? "buyPressureTrendUnavailable" : null,
    !priceAccelerationAvailable ? "priceAccelerationUnavailable" : null
  ].filter((reason): reason is string => Boolean(reason));
  const failureNames: Partial<Record<keyof typeof checks, string>> = {
    dexBuyPressureHealthy: "weakDexBuyPressure",
    buyPressureStable: "buyPressureDeteriorating",
    buyPressurePersistent: "insufficientPressurePersistence",
    verifiedBuyerBreadth: "verifiedBuyerBreadthLow"
  };
  const failed = Object.entries(checks)
    .filter(([, value]) => !value)
    .map(([key]) => failureNames[key as keyof typeof checks] ?? key);
  // A score calculated with missing rolling inputs is diagnostic only; it is
  // not a measured filter failure.
  if (pendingReasons.length > 0) {
    const scoreFailure = failed.indexOf("recalibratedScorePassed");
    if (scoreFailure >= 0) failed.splice(scoreFailure, 1);
  }
  const evaluationStatus = failed.length > 0
    ? "REJECTED"
    : pendingReasons.length > 0
      ? fourSnapshotsAvailable ? "UNEVALUABLE" : "PENDING_CONFIRMATION"
      : "WOULD_BUY";
  const passed = evaluationStatus === "WOULD_BUY";
  const netEdgeDiagnostic = {
    status: projectedNetEdgePercent >= 4 &&
      projectedGrossEdgePercent >= execution.roundTripCostPercent * 1.5
      ? "ESTIMATED_EDGE_PRESENT" : "PROJECTED_EDGE_UNCERTAIN",
    hardGate: false,
    calibrated: false
  };
  const reportingFlags = {
    weakDexBuyPressure: !checks.dexBuyPressureHealthy,
    buyPressureDeteriorating: !checks.buyPressureStable,
    insufficientPressurePersistence: !checks.buyPressurePersistent,
    verifiedBuyerBreadthLow: !checks.verifiedBuyerBreadth,
    participantDataUnavailable: !participantDataAvailable
  };
  return {
    decisionSchemaVersion: DECISION_SCHEMA_VERSION,
    evaluationStatus,
    passed,
    checks,
    failed,
    pendingReasons,
    reportingFlags,
    regimeEvidenceMode:
      intelligence.solRegime === "UNKNOWN" || intelligence.memeMarketRegime === "UNKNOWN"
        ? "TOKEN_LOCAL_FALLBACK" : "MEASURED_GLOBAL_REGIME",
    participantEvidenceMode: participantDataAvailable ? "HELIUS_VERIFIED" : "DEX_FOUR_SNAPSHOT_FALLBACK",
    uniqueBuyerRatio,
    v4Score,
    projectedGrossEdgePercent,
    projectedNetEdgePercent,
    netEdgeDiagnostic,
    execution
  };
}

async function ensureShadowConfig() {
  const configs = await strategyConfigVersionRepository.list(50);
  const existing = configs.find((config) =>
    (config.configJson as Record<string, unknown>).releaseKey === RELEASE_KEY
  );
  if (existing) return existing;
  const active = await strategyConfigVersionRepository.ensureActiveDefault();
  return strategyConfigVersionRepository.createDraft({
    name: "Persistent Breakout Challenger v4",
    description: "Paper-only persistent-breakout challenger with multi-snapshot confirmation, cost-aware sizing, actual participant breadth, regime gates, failed-breakout exits, and stronger post-TP1 retention.",
    configJson: {
      releaseKey: RELEASE_KEY,
      paperOnly: true,
      automaticPromotionEnabled: false,
      entryRules: {
        stabilizedRecoveryEnabled: false,
        minimumSnapshots: 4,
        minimumPersistentBreakoutObservations: 3,
        minimumLiquidityChangePercent: 0,
        minimumVolumeRetentionRatio: 0.6,
        minimumVolumeAcceleration: 0.8,
        minimumBuyPressure: 0.58,
        minimumPositiveBuyPressureObservations: 3,
        minimumActualUniqueBuyerRatio: 0.35,
        participantVerificationRequired: false,
        unverifiedMinimumBuyPressure: 0.62,
        unverifiedMinimumPositiveBuyPressureObservations: 4,
        maximumPriceChange5m: 35,
        minimumProjectedNetEdgePercent: 4,
        maximumRoundTripCostPercent: 8,
        maximumPositionUsd: 20
      },
      exitShadowRules: {
        failedBreakoutLossRangePercent: [-15, -10],
        postTp1TrailingDistancePercent: [8, 10],
        postTp1ProtectiveFloorPercent: [-5, -3],
        momentumReversalSecondPartial: true,
        immediateLiquidityDeteriorationExit: true
      },
      promotionRequirements: {
        minimumComparableTrades: MIN_COMPARABLE_TRADES,
        minimumComparableTradesPerRegime: MIN_COMPARABLE_TRADES_PER_REGIME,
        positiveNetExpectancyAfterExecutionCostsRequired: true,
        higherNetProfitAfterExecutionCostsRequired: true,
        improvedMedianReturnRequired: true,
        smallerWorstDrawdownRequired: true,
        noIncreaseInLiquidityCollapseLosses: true,
        completeTimelinesAndShadowOutcomesRequired: true,
        manualApprovalRequired: true
      }
    },
    source: "operator_shadow",
    createdFromVersionId: active.id,
    createdReason: "Operator-requested v4 challenger after repairing all 55 v3 canonical timelines; active v3 remains immutable.",
    status: "SHADOW_TESTING"
  });
}

export const entryStrategyChallengerService = {
  ensureShadowConfig,

  async record(input: {
    buySignalId: string;
    tokenAddress: string;
    pairAddress: string;
    activeWouldBuy: boolean;
    activeScore: number;
    pair: NormalizedDexPair;
    intelligence: MarketIntelligence;
    setupType: BuySetupType;
    risk: BuyRiskState;
    requestedPositionUsd?: number | null;
  }) {
    const active = await strategyConfigVersionRepository.ensureActiveDefault();
    const shadow = await ensureShadowConfig();
    const evaluation = evaluatePersistentBreakoutV4(input);
    const shadowWouldBuy = input.activeWouldBuy && evaluation.passed;
    return shadowStrategyResultRepository.create({
      activeConfigVersionId: active.id,
      shadowConfigVersionId: shadow.id,
      tokenAddress: input.tokenAddress,
      pairAddress: input.pairAddress,
      buySignalId: input.buySignalId,
      activeDecision: input.activeWouldBuy ? "BUY" : "REJECT",
      shadowDecision: shadowWouldBuy ? "BUY" : evaluation.evaluationStatus,
      activeScore: input.activeScore,
      shadowScore: evaluation.v4Score,
      activeWouldBuy: input.activeWouldBuy,
      shadowWouldBuy,
      estimatedDifferenceJson: {
        paperOnly: true,
        challenger: RELEASE_KEY,
        memeMarketRegime: input.intelligence.memeMarketRegime,
        solRegime: input.intelligence.solRegime,
        tokenRegime: input.intelligence.regime,
        evaluation
      }
    });
  },

  finalizeOutcome(input: {
    buySignalId: string;
    outcomeLabel: string;
    finalReturnPercent: number;
    realizedPnlUsd: number;
    maxDrawdownPercent: number;
  }) {
    return shadowStrategyResultRepository.finalizeForSignal(input);
  },

  repairMissingFinalizations() {
    return shadowStrategyResultRepository.repairMissingFinalizations();
  },

  async report() {
    const shadow = await ensureShadowConfig();
    const combinedResults = (await shadowStrategyResultRepository.list(500))
      .filter((result) => result.shadowConfigVersionId === shadow.id);
    // Only prospectively recorded decisions using the corrected measured-data
    // semantics may satisfy promotion gates. Legacy V4 evidence remains immutable
    // and visible for audit, but it cannot contribute to the 25-trade target.
    const allResults = combinedResults.filter((result) =>
      decisionSchemaVersion(result) === DECISION_SCHEMA_VERSION
    );
    const originalResults = combinedResults.filter((result) =>
      decisionSchemaVersion(result) !== DECISION_SCHEMA_VERSION
    );
    const results = allResults.filter((result) => result.actualOutcomeIfAvailable !== null);
    const active = results.filter((result) => result.activeWouldBuy);
    const challenger = results.filter((result) => result.shadowWouldBuy);
    const toComparableOutcomes = (cohort: typeof results): ComparableOutcome[] =>
      cohort.map((result) => ({
        finalReturnPercent: Number(result.estimatedDifference?.actualFinalReturnPercent ?? 0),
        maxDrawdownPercent: Number(result.estimatedDifference?.actualMaxDrawdownPercent ?? 0),
        executionCostPercent: Number(result.estimatedDifference?.actualExecutionCostPercent ?? 0),
        regime: comparisonRegime(result)
      }));
    const selectionQualityComparison = evaluateEntryChallengerPromotion(
      toComparableOutcomes(active),
      toComparableOutcomes(challenger)
    );
    const activeOpportunityOutcomes = toComparableOutcomes(active);
    const challengerPortfolioOutcomes = active.map((result) => result.shadowWouldBuy
      ? toComparableOutcomes([result])[0]
      : {
          finalReturnPercent: 0,
          maxDrawdownPercent: 0,
          executionCostPercent: 0,
          regime: comparisonRegime(result)
        });
    const portfolioPolicyComparison = evaluateEntryChallengerPromotion(
      activeOpportunityOutcomes,
      challengerPortfolioOutcomes
    );
    const matchedAcceptedComparison = evaluateEntryChallengerPromotion(
      toComparableOutcomes(challenger),
      toComparableOutcomes(challenger)
    );
    const byRegime = [...new Set(challenger.map(comparisonRegime))].map((regime) => ({
      regime,
      ...evaluateEntryChallengerPromotion(
        toComparableOutcomes(active.filter((result) => comparisonRegime(result) === regime)),
        toComparableOutcomes(challenger.filter((result) => comparisonRegime(result) === regime))
      )
    }));
    const sampledRegimes = byRegime.filter((result) => result.challengerMetrics.count >= 10);
    const regimeGatePassed = sampledRegimes.length > 0 && sampledRegimes.every((result) =>
      result.challengerMetrics.expectancyPercent > 0 &&
      result.challengerMetrics.netProfitPercent > result.activeMetrics.netProfitPercent
    );
    const activeLiquidityCollapseRate = active.length
      ? active.filter((result) => result.actualOutcomeIfAvailable === "LIQUIDITY_COLLAPSE").length / active.length
      : 0;
    const challengerLiquidityCollapseRate = challenger.length
      ? challenger.filter((result) => result.actualOutcomeIfAvailable === "LIQUIDITY_COLLAPSE").length / challenger.length
      : 0;
    const noIncreaseInLiquidityCollapseLosses =
      challenger.length > 0 &&
      challengerLiquidityCollapseRate <= activeLiquidityCollapseRate;
    const completeTimelinesAndShadowOutcomes = challenger.every((result) =>
      result.actualOutcomeIfAvailable !== null &&
      result.estimatedDifference?.actualFinalReturnPercent !== undefined &&
      result.estimatedDifference?.actualExecutionCostPercent !== undefined &&
      result.estimatedDifference?.memeMarketRegime !== undefined &&
      result.estimatedDifference?.solRegime !== undefined
    );
    const promotionAllowed =
      challenger.length >= MIN_COMPARABLE_TRADES &&
      selectionQualityComparison.challengerMetrics.expectancyPercent > 0 &&
      selectionQualityComparison.challengerMetrics.medianReturnPercent > 0 &&
      portfolioPolicyComparison.challengerMetrics.netProfitPercent >
        portfolioPolicyComparison.activeMetrics.netProfitPercent &&
      portfolioPolicyComparison.challengerMetrics.worstDrawdownPercent >
        portfolioPolicyComparison.activeMetrics.worstDrawdownPercent &&
      regimeGatePassed &&
      noIncreaseInLiquidityCollapseLosses &&
      completeTimelinesAndShadowOutcomes;
    const rejectedByRule = new Map<string, number>();
    const buyerEvidenceFlags = new Map<string, number>();
    for (const result of allResults.filter((item) => !item.shadowWouldBuy)) {
      const evaluation = result.estimatedDifference?.evaluation as Record<string, unknown> | undefined;
      const evaluationStatus = String(evaluation?.evaluationStatus ?? "REJECTED");
      const failed = Array.isArray(evaluation?.failed) ? evaluation.failed : [];
      if (evaluationStatus === "REJECTED") {
        for (const rule of failed) rejectedByRule.set(String(rule), (rejectedByRule.get(String(rule)) ?? 0) + 1);
      }
      const flags = evaluation?.reportingFlags as Record<string, unknown> | undefined;
      for (const [flag, active] of Object.entries(flags ?? {})) {
        if (active) buyerEvidenceFlags.set(flag, (buyerEvidenceFlags.get(flag) ?? 0) + 1);
      }
    }
    const activeOpportunities = allResults.filter((result) => result.activeWouldBuy);
    const lifecycleStatus = (result: typeof allResults[number]) => String(
      (result.estimatedDifference?.evaluation as Record<string, unknown> | undefined)?.evaluationStatus ??
      (result.shadowWouldBuy ? "WOULD_BUY" : "REJECTED")
    );
    const funnel = {
      evaluated: allResults.length,
      activeOpportunities: activeOpportunities.length,
      rejected: activeOpportunities.filter((result) => lifecycleStatus(result) === "REJECTED").length,
      pendingConfirmation: activeOpportunities.filter((result) => lifecycleStatus(result) === "PENDING_CONFIRMATION").length,
      unevaluable: activeOpportunities.filter((result) => lifecycleStatus(result) === "UNEVALUABLE").length,
      accepted: activeOpportunities.filter((result) => result.shadowWouldBuy).length,
      purchased: allResults.filter((result) => result.shadowWouldBuy && result.paperPositionId !== null).length,
      openPositions: allResults.filter((result) =>
        result.shadowWouldBuy && ["OPEN", "PARTIALLY_CLOSED"].includes(result.positionStatus ?? "")
      ).length,
      completed: challenger.length,
      successfullyFinalized: challenger.filter((result) =>
        result.actualOutcomeIfAvailable !== null &&
        result.estimatedDifference?.actualFinalReturnPercent !== undefined
      ).length,
      pendingFinalization: allResults.filter((result) =>
        result.shadowWouldBuy && result.paperPositionId !== null &&
        !["OPEN", "PARTIALLY_CLOSED"].includes(result.positionStatus ?? "") &&
        result.actualOutcomeIfAvailable === null
      ).length,
      rejectedByRule: [...rejectedByRule.entries()]
        .map(([rule, count]) => ({ rule, count }))
        .sort((a, b) => b.count - a.count),
      buyerEvidenceFlags: [...buyerEvidenceFlags.entries()]
        .map(([flag, count]) => ({ flag, count }))
        .sort((a, b) => b.count - a.count)
    };
    const originalCompleted = originalResults.filter((result) =>
      result.shadowWouldBuy && result.actualOutcomeIfAvailable !== null
    ).length;
    const correctedCompleted = challenger.length;
    const combinedCompleted = combinedResults.filter((result) =>
      result.shadowWouldBuy && result.actualOutcomeIfAvailable !== null
    ).length;
    return {
      shadowConfig: shadow,
      evidenceCohorts: {
        promotionEligibleSchema: DECISION_SCHEMA_VERSION,
        correctedMeasuredData: {
          evaluated: allResults.length,
          acceptedCompletedTrades: correctedCompleted,
          requiredAcceptedTrades: MIN_COMPARABLE_TRADES,
          promotionEligible: true
        },
        originalV4: {
          evaluated: originalResults.length,
          acceptedCompletedTrades: originalCompleted,
          promotionEligible: false,
          status: "AUDIT_ONLY"
        },
        combinedHistory: {
          evaluated: combinedResults.length,
          acceptedCompletedTrades: combinedCompleted,
          promotionEligible: false,
          status: "AUDIT_ONLY"
        }
      },
      activeMetrics: selectionQualityComparison.activeMetrics,
      challengerMetrics: selectionQualityComparison.challengerMetrics,
      requirements: selectionQualityComparison.requirements,
      selectionQualityComparison,
      portfolioPolicyComparison,
      matchedAcceptedComparison,
      funnel,
      comparisonSemantics: {
        selectionQuality: "All active entries versus the subset the challenger selected.",
        portfolioPolicy: "Identical opportunity stream; challenger rejections receive zero return and zero drawdown.",
        matchedAccepted: "Only positions accepted by both policies, evaluated on the identical realized position outcome."
      },
      promotionAllowed,
      regimeGatePassed,
      minimumTradesPerEvaluatedRegime: MIN_COMPARABLE_TRADES_PER_REGIME,
      noIncreaseInLiquidityCollapseLosses,
      activeLiquidityCollapseRate,
      challengerLiquidityCollapseRate,
      completeTimelinesAndShadowOutcomes,
      byRegime,
      status: promotionAllowed ? "READY_FOR_MANUAL_REVIEW" : "SHADOW_TESTING",
      automaticPromotionEnabled: false
    };
  }
};
