import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";
import { shadowExitTrialRepository } from "../../db/repositories/shadowExitTrialRepository.js";
import { shadowStrategyResultRepository } from "../../db/repositories/shadowStrategyResultRepository.js";
import { strategyConfigVersionRepository } from "../../db/repositories/strategyConfigVersionRepository.js";
import type { MarketIntelligence } from "../buyStrategy/marketIntelligenceService.js";
import type { BuyRiskState, BuySetupType } from "../buyStrategy/types.js";
import { EXIT_REPLAY_VERSION, NO_OP_PARITY_STRATEGY } from "./exitStrategyReplayService.js";
import { evaluateEntryChallengerPromotion } from "./entryStrategyChallengerService.js";
import { V5_COMBINED_EXIT_STRATEGY, V5_DECISION_SCHEMA_VERSION, V5_LIQUIDITY_EVIDENCE_SCHEMA_VERSION, V5_PAPER_ACCOUNT_NAME, V5_RELEASE_KEY, V5_TIMELINE_VERSION } from "./v5StrategyConstants.js";
import type { BuySignalEvaluation } from "../buyStrategy/types.js";
import { buySignalRepository } from "../../db/repositories/buySignalRepository.js";
import { paperBuyExecutionService } from "../paperTrading/paperBuyExecutionService.js";
import { paperAccountService } from "../paperTrading/paperAccountService.js";
import { prisma } from "../../db/client.js";
import { logger } from "../../utils/logger.js";
import { createHash } from "node:crypto";
import { evaluateCashWeightedPortfolio } from "./cashWeightedPortfolioService.js";
import { strategyRuntimeConfigService } from "./strategyRuntimeConfigService.js";
import { entryRiskModelRepository } from "../../db/repositories/entryRiskModelRepository.js";
import { trainMultiTargetEntryModels } from "./multiTargetEntryModelService.js";
import { buildV5LiquidityControlEvidence } from "./v5LiquidityControlEvidenceService.js";
import { onChainOwnershipRiskService } from "../buyStrategy/onChainOwnershipRiskService.js";
import { selectV7AdaptiveExitPlan, V7_EXIT_POLICY_SCHEMA_VERSION, V7_EXIT_TEMPLATE_VALUES } from "../paperTrading/v7AdaptiveExitPlanService.js";
const MIN_COMPARABLE_TRADES = 25;
const MIN_COMPARABLE_TRADES_PER_REGIME = 10;
const V7_MIN_CONFIRMATION_SPAN_MINUTES = 8;

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value as Record<string, unknown>)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(",")}}`;
  return JSON.stringify(value);
}

function hash(value: unknown) {
  return createHash("sha256").update(canonical(value)).digest("hex");
}

function v5FeatureCompleteness(input: BuySignalEvaluation, evaluation: ReturnType<typeof evaluateAdaptiveBreakoutV5>) {
  const fields = {
    fourSnapshots: evaluation.recentWindow.sampleCount >= 4,
    liquidityTrend: evaluation.recentWindow.liquidityChangePercent !== null,
    volumeTrend: evaluation.recentWindow.volumeRetentionRatio !== null,
    pressureTrend: input.marketIntelligence.buyPressureChange !== null,
    priceAcceleration: input.marketIntelligence.priceAcceleration !== null,
    priceTrajectory: evaluation.recentWindow.priceChangePercent !== null &&
      evaluation.recentWindow.distanceFromRecentHighPercent !== null,
    solRegime: Boolean(input.marketIntelligence.solRegime && input.marketIntelligence.solRegime !== "UNKNOWN"),
    memeMarketRegime: Boolean(input.marketIntelligence.memeMarketRegime && input.marketIntelligence.memeMarketRegime !== "UNKNOWN"),
    tokenRegime: Boolean(input.marketIntelligence.regime),
    participantEvidence: input.marketIntelligence.actualUniqueParticipants5m !== null,
    creatorRisk: input.risk.creatorRisk !== "UNKNOWN",
    connectedWalletRisk: input.risk.connectedWalletRisk !== "UNKNOWN"
  };
  const available = Object.values(fields).filter(Boolean).length;
  return {
    schemaVersion: "v5-feature-completeness-v1",
    percent: available / Object.keys(fields).length * 100,
    available,
    total: Object.keys(fields).length,
    fields,
    missing: Object.entries(fields).filter(([, present]) => !present).map(([name]) => name)
  };
}

async function v5Identity(shadow: Awaited<ReturnType<typeof ensureShadowConfig>>) {
  const config = shadow.configJson as Record<string, unknown>;
  const runtime = await strategyRuntimeConfigService.resolveForConfig(shadow.id);
  return {
    decisionSchemaVersion: String(config.decisionSchemaVersion ?? V5_DECISION_SCHEMA_VERSION),
    strategyHash: runtime.strategyHash,
    entryRuleHash: hash(config.entryRules ?? {}),
    exitPolicyHash: hash(config.exitShadowRules ?? {}),
    timelineVersion: V5_TIMELINE_VERSION,
    replayVersion: EXIT_REPLAY_VERSION
  };
}

type ComparableOutcome = {
  finalReturnPercent: number;
  maxDrawdownPercent: number;
  executionCostPercent: number;
  regime: string;
};

function regime(result: { estimatedDifference?: Record<string, unknown> | null }) {
  return [
    result.estimatedDifference?.solRegime ?? "UNKNOWN",
    result.estimatedDifference?.memeMarketRegime ?? "UNKNOWN",
    result.estimatedDifference?.tokenRegime ?? "UNKNOWN"
  ].join(":");
}

function estimateExecution(pair: NormalizedDexPair, requestedPositionUsd: number) {
  const liquidityUsd = Math.max(pair.liquidityUsd ?? 0, 1);
  const positionUsd = Math.max(5, Math.min(20, requestedPositionUsd, liquidityUsd * 0.0005));
  const impactPercent = positionUsd / Math.max(liquidityUsd / 2, 1) * 100;
  const volatilityPercent = Math.min(8, Math.abs(pair.priceChange5m) * 0.07);
  const networkPercent = 0.02 / positionUsd * 100;
  const roundTripCostPercent = 2.2 + impactPercent * 3 + volatilityPercent + networkPercent;
  return {
    positionUsd,
    roundTripCostPercent,
    quoteFresh: (pair.observedAtMs ?? Date.now()) >= Date.now() - 30_000,
    costWithinLimit: roundTripCostPercent <= 8,
    realisticExitLiquidity: liquidityUsd >= Math.max(10_000, positionUsd * 1_000)
  };
}

export function v5UncertaintyCap(input: {
  requestedPositionUsd: number;
  risk?: BuyRiskState;
  intelligence: MarketIntelligence;
}) {
  const ownershipUncertain = !input.risk ||
    input.risk.creatorRisk === "UNKNOWN" ||
    input.risk.connectedWalletRisk === "UNKNOWN";
  // MarketIntelligence exposes participant counts only after the upstream
  // confidence/coverage gate accepts MEDIUM or HIGH evidence.
  const participantsUncertain = input.intelligence.actualUniqueParticipants5m === null;
  const applied = ownershipUncertain || participantsUncertain;
  return {
    applied,
    ownershipUncertain,
    participantsUncertain,
    positionUsd: applied ? Math.min(5, input.requestedPositionUsd) : input.requestedPositionUsd
  };
}

export function resolveV5RebuyState(input: {
  collapsedPairCount: number;
  recentLossCount24h: number;
  recentStopLossCount6h: number;
  recentSellCount: number;
}) {
  return input.collapsedPairCount > 0 ? "LIQUIDITY_COLLAPSE_PAIR" as const
    : input.recentLossCount24h >= 2 ? "TWO_LOSSES_24H" as const
      : input.recentStopLossCount6h > 0 ? "STOP_LOSS_6H" as const
        : input.recentSellCount > 0 ? "RECENT_SELL" as const
          : null;
}

export function resolveV5LiquidityControlDecision(input: {
  preliminaryPassed: boolean;
  status: "PASSED" | "UNKNOWN" | "CONFIRMED_FAILURE";
  positionUsd: number;
  uncertaintyPositionUsd: number;
  failed: string[];
}) {
  const confirmedFailure = input.status === "CONFIRMED_FAILURE";
  const unknown = input.status === "UNKNOWN";
  return {
    passed: input.preliminaryPassed && !confirmedFailure,
    evaluationStatus: confirmedFailure ? "REJECTED" as const : null,
    failed: confirmedFailure ? [...input.failed, "confirmedLiquidityControlPassed"] : input.failed,
    positionUsd: unknown ? Math.min(5, input.positionUsd) : input.positionUsd,
    uncertaintyPositionUsd: unknown ? Math.min(5, input.uncertaintyPositionUsd) : input.uncertaintyPositionUsd,
    uncertaintyApplied: unknown,
    confirmedFailure,
    unknown
  };
}

async function v5LaneRisk(activeRisk: BuyRiskState | undefined, tokenAddress: string, pairAddress: string) {
  const rows = await prisma.$queryRaw<Array<{
    recentSellCount: number;
    recentStopLossCount6h: number;
    recentLossCount24h: number;
    collapsedPairCount: number;
  }>>`
    SELECT
      count(*) FILTER (WHERE lower(token_address) = lower(${tokenAddress})
        AND strategy_lane = 'V5' AND status NOT IN ('OPEN', 'PARTIALLY_CLOSED')
        AND COALESCE(closed_at, exit_ts, updated_at) >= now() - interval '60 minutes')::int AS "recentSellCount",
      count(*) FILTER (WHERE lower(token_address) = lower(${tokenAddress})
        AND strategy_lane = 'V5' AND exit_reason = 'STOP_LOSS'
        AND COALESCE(closed_at, exit_ts, updated_at) >= now() - interval '6 hours')::int AS "recentStopLossCount6h",
      count(*) FILTER (WHERE lower(token_address) = lower(${tokenAddress})
        AND strategy_lane = 'V5' AND realized_pnl_usd < 0
        AND status NOT IN ('OPEN', 'PARTIALLY_CLOSED')
        AND COALESCE(closed_at, exit_ts, updated_at) >= now() - interval '24 hours')::int AS "recentLossCount24h",
      count(*) FILTER (WHERE lower(pair_address) = lower(${pairAddress}) AND (
        exit_reason = 'LIQUIDITY_COLLAPSE' OR (
          exit_reason = 'V5_ADAPTIVE_EXIT' AND entry_liquidity_usd > 0
          AND current_liquidity_usd <= entry_liquidity_usd * 0.6
        )
      ))::int AS "collapsedPairCount"
    FROM paper_positions
    WHERE paper_account_id IS NOT NULL
  `;
  const row = rows[0] ?? {
    recentSellCount: 0, recentStopLossCount6h: 0, recentLossCount24h: 0, collapsedPairCount: 0
  };
  const rebuyBlockReason = resolveV5RebuyState(row);
  return activeRisk ? {
    ...activeRisk,
    recentLossCount24h: row.recentLossCount24h,
    recentSellCooldownActive: rebuyBlockReason !== null,
    rebuyBlockReason
  } : activeRisk;
}

export function evaluateAdaptiveBreakoutV5(input: {
  pair: NormalizedDexPair;
  intelligence: MarketIntelligence;
  setupType: BuySetupType;
  risk?: BuyRiskState;
  requestedPositionUsd?: number | null;
}) {
  const { pair, intelligence, setupType, risk } = input;
  const uncertainty = v5UncertaintyCap({
    requestedPositionUsd: input.requestedPositionUsd ?? 5,
    risk,
    intelligence
  });
  const execution = estimateExecution(pair, uncertainty.positionUsd);
  const participantRatio = intelligence.actualUniqueParticipants5m === null
    ? null
    : intelligence.actualUniqueParticipants5m / Math.max(pair.buys5m + pair.sells5m, 1);
  const requiredPressure = participantRatio === null ? 0.63 : 0.6;
  const recentWindowSampleCount = intelligence.recentWindowSampleCount ?? 0;
  const recentBreakouts = intelligence.recentBreakoutObservations ?? 0;
  const recentPositivePressure = intelligence.recentPositiveBuyPressureObservations ?? 0;
  const recentLiquidityChange = intelligence.recentLiquidityChangePercent ?? null;
  const recentVolumeRetention = intelligence.recentVolumeRetentionRatio ?? null;
  const recentPriceChange = intelligence.recentPriceChangePercent ?? null;
  const distanceFromRecentHigh = intelligence.distanceFromRecentHighPercent ?? null;
  const marketCap = pair.marketCap ?? pair.fdv ?? 0;
  const pairAgeMinutes = pair.pairCreatedAt
    ? Math.max(0, (Date.now() - new Date(pair.pairCreatedAt).getTime()) / 60_000)
    : null;
  const preferredMarketCap = marketCap >= 75_000 && marketCap <= 300_000;
  const highMarketCapPenalty = marketCap > 300_000 ? 8 : 0;
  const exhaustionPenalty = (recentPriceChange ?? pair.priceChange5m) > 12 ? 24 : 0;
  const repeatLossPenalty = (risk?.recentLossCount24h ?? 0) * 20;
  const v5Score = Math.max(0, Math.min(100, Math.round(
    35 +
    Math.min(24, recentBreakouts * 8) +
    Math.min(16, recentPositivePressure * 4) +
    Math.max(-12, Math.min(12, (recentLiquidityChange ?? -12) + 4)) +
    Math.max(-12, Math.min(12, ((recentVolumeRetention ?? 0) - 0.55) * 30)) +
    (preferredMarketCap ? 8 : 0) -
    highMarketCapPenalty - exhaustionPenalty - repeatLossPenalty -
    execution.roundTripCostPercent * 1.5
  )));

  const availability = {
    fourSnapshots: recentWindowSampleCount >= 4,
    timeDistinctConfirmation: recentWindowSampleCount >= 4 &&
      (intelligence.recentObservationSpanMinutes ?? 0) >= V7_MIN_CONFIRMATION_SPAN_MINUTES,
    liquidityTrend: recentLiquidityChange !== null,
    volumeTrend: recentVolumeRetention !== null && intelligence.volumeAcceleration !== null,
    pressureTrend: intelligence.buyPressureChange !== null,
    acceleration: intelligence.priceAcceleration !== null,
    priceTrajectory: recentPriceChange !== null && distanceFromRecentHigh !== null
  };
  const checks = {
    baselineMarketCap: marketCap >= 75_000 && marketCap <= 1_500_000,
    baselineLiquidity: (pair.liquidityUsd ?? 0) >= 10_000,
    baselinePairAge: pairAgeMinutes !== null && pairAgeMinutes >= 15 && pairAgeMinutes <= 24 * 60,
    baselineTransactions: pair.buys5m + pair.sells5m >= 10,
    timeDistinctConfirmation: availability.timeDistinctConfirmation,
    breakoutOnly: setupType === "MARKET_BREAKOUT" || (
      recentBreakouts >= 3 && pair.priceChange5m >= 2 && pair.priceChange5m <= 12
    ),
    persistentBreakout: !availability.fourSnapshots || recentBreakouts >= 3,
    stableLiquidity: !availability.liquidityTrend || (recentLiquidityChange ?? 0) >= -2,
    volumeRetained: !availability.volumeTrend || (
      (recentVolumeRetention ?? 0) >= 0.65 &&
      (intelligence.volumeAcceleration ?? 0) >= 0.8
    ),
    // Average trade value is useful context, but it must not silently turn otherwise
    // persistent buy pressure into a rejection. Only explicitly suspicious flow fails.
    sustainedBuyPressure:
      intelligence.flowQuality !== "suspicious" &&
      intelligence.buyPressure >= requiredPressure &&
      recentPositivePressure >= 3,
    pressureNotReversing: !availability.pressureTrend || (intelligence.buyPressureChange ?? 0) >= -0.025,
    priceNotDecelerating: !availability.acceleration || (intelligence.priceAcceleration ?? 0) >= -3,
    priceNotLateOrExhausted: pair.priceChange5m >= 2 && pair.priceChange5m <= 12,
    // A confirmed breakout normally trades at or near its rolling high. Requiring it
    // to be 3% below that high contradicted persistent-breakout confirmation and
    // effectively selected pullbacks. Accept a controlled 2–12% four-snapshot move
    // near the high, while rejecting both vertical pumps and failed breakouts.
    nonChasingEntryCombination: !availability.priceTrajectory || (
      (recentPriceChange ?? 100) >= 2 &&
      (recentPriceChange ?? 100) <= 12 &&
      (distanceFromRecentHigh ?? -100) >= -6 &&
      pair.volume5m >= 10_000
    ),
    noActiveCollapse: pair.priceChange5m > -12,
    supportiveRegime:
      intelligence.solRegime !== "RISK_OFF" &&
      intelligence.memeMarketRegime !== "RISK_OFF",
    ownershipRiskPassed: risk?.creatorRisk !== "HIGH" && risk?.connectedWalletRisk !== "HIGH",
    noRecentTokenLoss:
      risk?.rebuyBlockReason === null &&
      (risk?.recentLossCount24h ?? 0) === 0,
    freshQuote: execution.quoteFresh,
    costWithinLimit: execution.costWithinLimit,
    realisticExitLiquidity: execution.realisticExitLiquidity
  };
  const pendingReasons = [
    !availability.fourSnapshots ? "awaitingFourSnapshots" : null,
    availability.fourSnapshots && !availability.timeDistinctConfirmation ? "awaitingMinimumConfirmationSpan" : null,
    !availability.liquidityTrend ? "liquidityTrendUnavailable" : null,
    !availability.volumeTrend ? "volumeTrendUnavailable" : null,
    !availability.pressureTrend ? "pressureTrendUnavailable" : null,
    !availability.acceleration ? "priceAccelerationUnavailable" : null,
    !availability.priceTrajectory ? "priceTrajectoryUnavailable" : null
  ].filter((value): value is string => Boolean(value));
  const failed = Object.entries(checks).filter(([, passed]) => !passed).map(([name]) => name);
  const evaluationStatus = failed.length
    ? "REJECTED"
    : pendingReasons.length
      ? availability.fourSnapshots ? "UNEVALUABLE" : "PENDING_CONFIRMATION"
      : "WOULD_BUY";
  return {
    decisionSchemaVersion: V5_DECISION_SCHEMA_VERSION,
    evaluationStatus,
    passed: evaluationStatus === "WOULD_BUY",
    checks,
    failed,
    pendingReasons,
    participantEvidenceMode: participantRatio === null ? "DEX_FOUR_SNAPSHOT_FALLBACK" : "HELIUS_VERIFIED",
    participantRatio,
    flowDiagnostics: {
      quality: intelligence.flowQuality,
      currentBuyPressure: intelligence.buyPressure,
      requiredBuyPressure: requiredPressure,
      recentPositivePressureObservations: recentPositivePressure,
      impliedAverageTradeUsd: intelligence.impliedAverageTradeUsd
    },
    v5Score,
    scoreDiagnosticOnly: true,
    participantBreadthDiagnosticOnly: true,
    recentWindow: {
      sampleCount: recentWindowSampleCount,
      observations: intelligence.recentObservations ?? [],
      observationSpanMinutes: intelligence.recentObservationSpanMinutes ?? null,
      minimumRequiredSpanMinutes: V7_MIN_CONFIRMATION_SPAN_MINUTES,
      timeDistinctConfirmation: availability.timeDistinctConfirmation,
      latestObservationAgeSeconds: intelligence.latestObservationAgeSeconds ?? null,
      currentDexPriceChange5m: pair.priceChange5m,
      breakoutObservations: recentBreakouts,
      positiveBuyPressureObservations: recentPositivePressure,
      liquidityChangePercent: recentLiquidityChange,
      volumeRetentionRatio: recentVolumeRetention,
      priceChangePercent: recentPriceChange,
      distanceFromRecentHighPercent: distanceFromRecentHigh,
      volumeAtEntryUsd: pair.volume5m
    },
    calculationDiagnostics: {
      currentDexPriceChange5m: pair.priceChange5m,
      rollingSnapshotPriceChangePercent: recentPriceChange,
      priceAcceleration: intelligence.priceAcceleration,
      distanceFromRecentHighPercent: distanceFromRecentHigh,
      directionConflict: recentPriceChange !== null && pair.priceChange5m * recentPriceChange < 0,
      controlledWindowConflict: recentPriceChange !== null &&
        (pair.priceChange5m >= 2 && pair.priceChange5m <= 12) !==
        (recentPriceChange >= 2 && recentPriceChange <= 12),
      observationSpanMinutes: intelligence.recentObservationSpanMinutes ?? null
    },
    execution,
    uncertaintyPositionCap: uncertainty,
    policyNotes: {
      marketCapIsPriorityNotHardGate: true,
      missingParticipantDataIsNotARejection: true,
      maximumPositionUsdUnchanged: 20,
      realTradingEnabled: false
    }
  };
}

async function ensureShadowConfig() {
  const configs = await strategyConfigVersionRepository.list(100);
  const existing = configs.find((config) =>
    (config.configJson as Record<string, unknown>).releaseKey === V5_RELEASE_KEY
  );
  if (existing) {
    const exitRules = (existing.configJson as Record<string, unknown>).exitShadowRules as Record<string, unknown> | undefined;
    const legacyKeys = [
      "firstPartialProfitPercent", "firstPartialSellPercent", "secondProfitTargetPercent",
      "thirdProfitTargetPercent", "postPartialTrailingDistancePercent",
      "postPartialProtectiveFloorPercent", "postTp1ProfitFloorPercent",
      "failedBreakoutMinimumReturnPercent", "failedBreakoutConfirmationWindowMinutes",
      "liquidityEmergencyChangePercent"
    ];
    if (exitRules && legacyKeys.some((key) => key in exitRules)) {
      await prisma.$executeRaw`
        UPDATE strategy_config_versions
        SET config_json = jsonb_set(
          config_json,
          '{exitShadowRules}',
          (config_json->'exitShadowRules')
            - 'firstPartialProfitPercent' - 'firstPartialSellPercent'
            - 'secondProfitTargetPercent' - 'thirdProfitTargetPercent'
            - 'postPartialTrailingDistancePercent' - 'postPartialProtectiveFloorPercent'
            - 'postTp1ProfitFloorPercent' - 'failedBreakoutMinimumReturnPercent'
            - 'failedBreakoutConfirmationWindowMinutes' - 'liquidityEmergencyChangePercent',
          true
        )
        WHERE id = ${existing.id}::uuid
      `;
      return (await strategyConfigVersionRepository.getById(existing.id)) ?? existing;
    }
    return existing;
  }
  const active = await strategyConfigVersionRepository.ensureActiveDefault();
  return strategyConfigVersionRepository.createDraft({
    name: "Adaptive Breakout Risk Challenger v5",
    description: "Paper-only V7 challenger with immutable defensive, standard, or strong-trend exit templates selected from measured entry conditions.",
    configJson: {
      releaseKey: V5_RELEASE_KEY,
      decisionSchemaVersion: V5_DECISION_SCHEMA_VERSION,
      paperOnly: true,
      automaticPromotionEnabled: false,
      maximumPositionUsd: 20,
      entryRules: {
        minimumSnapshots: 4,
        recentWindowObservations: 4,
        minimumRecentBreakoutObservations: 3,
        minimumRecentLiquidityChangePercent: -2,
        minimumRecentVolumeRetentionRatio: 0.65,
        minimumVolumeAcceleration: 0.8,
        minimumBuyPressure: 0.6,
        minimumUnverifiedBuyPressure: 0.63,
        participantRatioDiagnosticReference: 0.35,
        maximumPriceChange5m: 12,
        maximumRecentPriceMovePercent: 12,
        maximumPullbackFromRecentHighPercent: 6,
        minimumVolume5mUsd: 10_000,
        nonChasingCombinationRequired: true,
        recentTokenLossesAllowed: 0,
        participantVerificationRequired: false,
        participantBreadthDiagnosticOnlyUntilValidated: true,
        compositeScoreDiagnosticOnly: true
      },
      exitShadowRules: {
        combinedStrategyName: V5_COMBINED_EXIT_STRATEGY,
        schemaVersion: V7_EXIT_POLICY_SCHEMA_VERSION,
        templates: V7_EXIT_TEMPLATE_VALUES,
        moonbagEnabled: false,
        selectionInputs: ["liquidity_stability", "volatility", "execution_cost", "exitability", "breakout_persistence", "buy_pressure", "market_regime", "token_age", "ownership_completeness", "position_liquidity_ratio", "distance_from_high", "modeled_loss_risk"],
        minimumCorroboratingDeteriorationSignals: 2
      },
      promotionRequirements: {
        minimumAcceptedCompletedTrades: MIN_COMPARABLE_TRADES,
        minimumTradesPerRegime: MIN_COMPARABLE_TRADES_PER_REGIME,
        positiveNetExpectancyAfterCosts: true,
        positiveMedianReturn: true,
        betterNetProfitThanV3: true,
        smallerWorstDrawdownThanV3: true,
        completeEntryAndExitReplayCoverage: true,
        minimumProspectiveReplayParityPercent: 95,
        minimumFeatureCompletenessPercent: 70,
        completeExecutionFillTelemetry: true,
        repeatedLiquidityCollapseLossesAllowed: 0,
        positiveCashWeightedPortfolioProfit: true,
        manualApprovalRequired: true
      }
    },
    source: "operator_shadow",
    createdFromVersionId: active.id,
    createdReason: "V7 starts a clean learning-complete prospective cohort with exact runtime identity and liquidity-control evidence. V3 and all V5-v6 and older schemas remain immutable and audit-only.",
    status: "SHADOW_TESTING"
  });
}

export const v5StrategyChallengerService = {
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
    const evaluation = evaluateAdaptiveBreakoutV5(input);
    const shadowWouldBuy = evaluation.passed;
    return shadowStrategyResultRepository.create({
      activeConfigVersionId: active.id,
      shadowConfigVersionId: shadow.id,
      tokenAddress: input.tokenAddress,
      pairAddress: input.pairAddress,
      buySignalId: input.buySignalId,
      activeDecision: input.activeWouldBuy ? "BUY" : "REJECT",
      shadowDecision: shadowWouldBuy ? "BUY" : evaluation.evaluationStatus,
      activeScore: input.activeScore,
      shadowScore: evaluation.v5Score,
      activeWouldBuy: input.activeWouldBuy,
      shadowWouldBuy,
      estimatedDifferenceJson: {
        paperOnly: true,
        challenger: V5_RELEASE_KEY,
        memeMarketRegime: input.intelligence.memeMarketRegime,
        solRegime: input.intelligence.solRegime,
        tokenRegime: input.intelligence.regime,
        evaluation
      }
    });
  },

  async evaluateIndependent(activeEvaluation: BuySignalEvaluation) {
    const shadow = await ensureShadowConfig();
    const baseIdentity = await v5Identity(shadow);
    const risk = await v5LaneRisk(
      activeEvaluation.risk,
      activeEvaluation.pair.tokenAddress,
      activeEvaluation.pair.pairAddress
    );
    const preliminaryEvaluation = evaluateAdaptiveBreakoutV5({
      pair: activeEvaluation.pair,
      intelligence: activeEvaluation.marketIntelligence,
      setupType: activeEvaluation.setupType,
      risk,
      requestedPositionUsd: activeEvaluation.suggestedPositionUsd
    });
    const finalistNeedsOwnership = preliminaryEvaluation.passed && (
      risk?.creatorRisk === "UNKNOWN" || risk?.connectedWalletRisk === "UNKNOWN"
    );
    const onChain = finalistNeedsOwnership
      ? await onChainOwnershipRiskService.inspect(activeEvaluation.pair.tokenAddress, activeEvaluation.pair.pairAddress).catch(() => null)
      : null;
    const liquidityControlEvidence = await buildV5LiquidityControlEvidence({
      pair: activeEvaluation.pair,
      intelligence: activeEvaluation.marketIntelligence,
      risk,
      onChain
    });
    const liquidityDecision = resolveV5LiquidityControlDecision({
      preliminaryPassed: preliminaryEvaluation.passed,
      status: liquidityControlEvidence.status,
      positionUsd: preliminaryEvaluation.execution.positionUsd,
      uncertaintyPositionUsd: preliminaryEvaluation.uncertaintyPositionCap.positionUsd,
      failed: preliminaryEvaluation.failed
    });
    const evaluation = {
      ...preliminaryEvaluation,
      evaluationStatus: liquidityDecision.evaluationStatus ?? preliminaryEvaluation.evaluationStatus,
      passed: liquidityDecision.passed,
      checks: { ...preliminaryEvaluation.checks, confirmedLiquidityControlPassed: !liquidityDecision.confirmedFailure },
      failed: liquidityDecision.failed,
      execution: {
        ...preliminaryEvaluation.execution,
        positionUsd: liquidityDecision.positionUsd
      },
      uncertaintyPositionCap: {
        ...preliminaryEvaluation.uncertaintyPositionCap,
        applied: preliminaryEvaluation.uncertaintyPositionCap.applied || liquidityDecision.uncertaintyApplied,
        liquidityControlUncertain: liquidityDecision.unknown,
        positionUsd: liquidityDecision.uncertaintyPositionUsd
      },
      liquidityControlEvidence
    };
    const adaptiveExitPlan = selectV7AdaptiveExitPlan({
      pair: activeEvaluation.pair,
      intelligence: activeEvaluation.marketIntelligence,
      liquidityEvidence: liquidityControlEvidence,
      positionUsd: evaluation.execution.positionUsd,
      roundTripCostPercent: evaluation.execution.roundTripCostPercent,
      v5Score: evaluation.v5Score
    });
    const identity = { ...baseIdentity, exitPolicyHash: adaptiveExitPlan.policyHash };
    const featureCompleteness = v5FeatureCompleteness(activeEvaluation, evaluation);
    const resolvedConfiguration = {
      schemaVersion: "v5-resolved-runtime-v1",
      strategyConfigVersionId: shadow.id,
      strategyVersion: shadow.version,
      strategyName: shadow.name,
      strategySource: shadow.source,
      strategyHash: identity.strategyHash,
      buyStrategy: activeEvaluation.runtimeConfig.buyStrategy,
      paperTrading: {
        ...activeEvaluation.runtimeConfig.paperTrading,
        minBuyScore: 0,
        maxDailyBuys: 0,
        maxPositionUsd: 20,
        startingBalanceUsd: 250,
        stopLossPercent: adaptiveExitPlan.stopLossPercent,
        emergencyStopPercent: adaptiveExitPlan.emergencyStopPercent,
        tp1Multiple: adaptiveExitPlan.tp1Multiple,
        tp1SellPercent: adaptiveExitPlan.tp1SellPercent,
        tp2Multiple: adaptiveExitPlan.tp2Multiple,
        tp2SellPercent: adaptiveExitPlan.tp2SellPercent,
        tp3Multiple: adaptiveExitPlan.tp3Multiple,
        tp3SellPercent: adaptiveExitPlan.tp3SellPercent,
        moonbagEnabled: false,
        moonbagPercent: 0,
        trailingStopActivationPercent: adaptiveExitPlan.trailingStopActivationPercent,
        trailingStopDistancePercent: adaptiveExitPlan.trailingStopDistancePercent
      },
      adaptiveExitPlan,
      hardSafetyLimits: activeEvaluation.runtimeConfig.hardSafetyLimits
    };
    const recent = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM v5_paper_decisions
      WHERE strategy_config_version_id = ${shadow.id}::uuid
        AND lower(token_address) = lower(${activeEvaluation.pair.tokenAddress})
        AND decision_status = ${evaluation.evaluationStatus}
        AND created_at >= now() - interval '15 minutes'
      LIMIT 1
    `;
    if (recent.length) return { status: "deduplicated", evaluation };

    const decisions = await prisma.$queryRaw<Array<{ id: string }>>`
      INSERT INTO v5_paper_decisions (
        strategy_config_version_id, token_address, pair_address, decision_status, evaluation_json,
        decision_schema_version, strategy_hash, entry_rule_hash, exit_policy_hash,
        timeline_version, replay_version, identity_complete,
        liquidity_evidence_schema_version, liquidity_control_status, liquidity_control_evidence_json
      ) VALUES (
        ${shadow.id}::uuid, ${activeEvaluation.pair.tokenAddress}, ${activeEvaluation.pair.pairAddress},
        ${evaluation.evaluationStatus}, ${JSON.parse(JSON.stringify({
          ...evaluation,
          identity,
          adaptiveExitPlan,
          featureCompleteness,
          resolvedConfiguration,
          regimes: {
            sol: activeEvaluation.marketIntelligence.solRegime,
            memeMarket: activeEvaluation.marketIntelligence.memeMarketRegime,
            token: activeEvaluation.marketIntelligence.regime
          }
        }))}, ${identity.decisionSchemaVersion}, ${identity.strategyHash}, ${identity.entryRuleHash},
        ${identity.exitPolicyHash}, ${identity.timelineVersion}, ${identity.replayVersion}, true,
        ${V5_LIQUIDITY_EVIDENCE_SCHEMA_VERSION}, ${liquidityControlEvidence.status},
        ${JSON.parse(JSON.stringify(liquidityControlEvidence))}
      ) RETURNING id
    `;
    const decisionId = decisions[0].id;
    if (!evaluation.passed) return { status: evaluation.evaluationStatus, decisionId, evaluation };

    const account = await paperAccountService.getOrCreateV5Account();
    await prisma.$executeRaw`
      UPDATE v5_paper_decisions SET paper_account_id = ${account.id}::uuid, updated_at = now()
      WHERE id = ${decisionId}::uuid
    `;
    const duplicatePosition = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM paper_positions
      WHERE paper_account_id = ${account.id}::uuid
        AND lower(token_address) = lower(${activeEvaluation.pair.tokenAddress})
        AND status IN ('OPEN', 'PARTIALLY_CLOSED')
      LIMIT 1
    `;
    if (duplicatePosition.length) {
      await prisma.$executeRaw`
        UPDATE v5_paper_decisions SET execution_status = 'SKIPPED_OPEN_V5_POSITION', updated_at = now()
        WHERE id = ${decisionId}::uuid
      `;
      return { status: "skipped_open_position", decisionId, evaluation };
    }

    const v5RuntimeConfig = {
      ...activeEvaluation.runtimeConfig,
      strategyConfigVersionId: shadow.id,
      strategyVersion: shadow.version,
      strategyName: shadow.name,
      strategySource: shadow.source,
      learnedOverridesApplied: false
    };
    const v5Signal: BuySignalEvaluation = {
      ...activeEvaluation,
      setupType: "MARKET_BREAKOUT",
      recommendation: "BUY_NOW",
      buyScore: evaluation.v5Score,
      suggestedPositionUsd: evaluation.execution.positionUsd,
      status: "preview",
      rejectionReason: null,
      signalType: "BUY_SIGNAL",
      reasons: [{
        reasonType: "v5_independent_entry",
        severity: "info",
        message: "Independent V5 paper entry passed every V5 filter; execution safety remains authoritative."
      }],
      sellPlan: {
        plannedStopLossPercent: adaptiveExitPlan.stopLossPercent,
        plannedTakeProfit1Percent: (adaptiveExitPlan.tp1Multiple - 1) * 100,
        plannedTakeProfit1SizePercent: adaptiveExitPlan.tp1SellPercent,
        plannedTakeProfit2Percent: (adaptiveExitPlan.tp2Multiple - 1) * 100,
        plannedTakeProfit2SizePercent: adaptiveExitPlan.tp2SellPercent,
        plannedTakeProfit3Percent: (adaptiveExitPlan.tp3Multiple - 1) * 100,
        plannedTakeProfit3SizePercent: adaptiveExitPlan.tp3SellPercent,
        plannedMoonbagPercent: 0
      },
      runtimeConfig: v5RuntimeConfig
    };
    // A lane-specific queue state prevents the default V3 paper worker from
    // claiming this signal during the synchronous V5 execution handoff.
    const signal = await buySignalRepository.create(v5Signal, { paperTradeStatus: "V5_AWAITING_EXECUTION" });
    await prisma.$executeRaw`
      UPDATE v5_paper_decisions SET buy_signal_id = ${signal.id}::uuid, execution_status = 'PENDING', updated_at = now()
      WHERE id = ${decisionId}::uuid
    `;
    let execution: Awaited<ReturnType<typeof paperBuyExecutionService.processBuySignal>>;
    try {
      execution = await paperBuyExecutionService.processBuySignal(signal.id, {
        lane: "V5",
        strategyConfigVersion: shadow,
        configOverrides: {
          minBuyScore: 0,
          maxDailyBuys: 0,
          maxPositionUsd: 20,
          startingBalanceUsd: 250,
          stopLossPercent: adaptiveExitPlan.stopLossPercent,
          emergencyStopPercent: adaptiveExitPlan.emergencyStopPercent,
          tp1Multiple: adaptiveExitPlan.tp1Multiple,
          tp1SellPercent: adaptiveExitPlan.tp1SellPercent,
          tp2Multiple: adaptiveExitPlan.tp2Multiple,
          tp2SellPercent: adaptiveExitPlan.tp2SellPercent,
          tp3Multiple: adaptiveExitPlan.tp3Multiple,
          tp3SellPercent: adaptiveExitPlan.tp3SellPercent,
          moonbagEnabled: false,
          moonbagPercent: 0,
          trailingStopActivationPercent: adaptiveExitPlan.trailingStopActivationPercent,
          trailingStopDistancePercent: adaptiveExitPlan.trailingStopDistancePercent
        },
        exitPlan: adaptiveExitPlan
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown V5 paper execution error";
      await Promise.all([
        prisma.$executeRaw`
          UPDATE v5_paper_decisions
          SET execution_status = 'EXECUTION_ERROR',
              evaluation_json = jsonb_set(evaluation_json, '{executionError}', to_jsonb(${message}::text), true),
              updated_at = now()
          WHERE id = ${decisionId}::uuid
        `,
        buySignalRepository.updatePaperTradeStatus({ id: signal.id, status: "PAPER_REJECTED" })
      ]);
      throw error;
    }
    const positionId = execution && typeof execution === "object" && "position" in execution
      ? String((execution as { position?: { id?: string } }).position?.id ?? "") || null : null;
    await prisma.$executeRaw`
      UPDATE v5_paper_decisions
      SET paper_position_id = ${positionId}::uuid,
          execution_status = ${String((execution as { status?: string })?.status ?? "unknown").toUpperCase()},
          updated_at = now()
      WHERE id = ${decisionId}::uuid
    `;
    logger.info("[V5_INDEPENDENT_PAPER_DECISION]", {
      tokenAddress: activeEvaluation.pair.tokenAddress,
      decisionId,
      executionStatus: (execution as { status?: string })?.status,
      paperPositionId: positionId
    });
    return { status: "executed", decisionId, evaluation, execution };
  },

  async report() {
    const shadow = await ensureShadowConfig();
    const identity = await v5Identity(shadow);
    const prospectivePredictionResearch = trainMultiTargetEntryModels(
      await entryRiskModelRepository.trainingRows(shadow.id)
    );
    const historicalIdentityRows = await prisma.$queryRaw<Array<{ count: number }>>`
      SELECT count(*)::int AS count FROM v5_paper_decisions
      WHERE strategy_config_version_id=${shadow.id}::uuid
        AND (identity_complete=false OR decision_schema_version IS DISTINCT FROM ${identity.decisionSchemaVersion})
    `;
    const cohortFunnelRows = await prisma.$queryRaw<Array<{
      decisionStatus: string;
      executionStatus: string | null;
      paperPositionId: string | null;
    }>>`
      SELECT decision_status AS "decisionStatus", execution_status AS "executionStatus",
        paper_position_id AS "paperPositionId"
      FROM v5_paper_decisions
      WHERE strategy_config_version_id=${shadow.id}::uuid
        AND decision_schema_version=${identity.decisionSchemaVersion}
    `;
    const independentRows = await prisma.$queryRaw<Array<{
      decisionStatus: string;
      executionStatus: string | null;
      paperPositionId: string | null;
      positionStatus: string | null;
      realizedReturnPercent: number | { toString(): string } | null;
      realizedPnlUsd: number | { toString(): string } | null;
      maxDrawdownPercent: number | { toString(): string } | null;
      maxGainPercent: number | { toString(): string } | null;
      initialPositionSizeUsd: number | { toString(): string } | null;
      executionCostUsd: number | { toString(): string } | null;
      fillsJson: unknown;
      exitReason: string | null;
      featureCompletenessPercent: number | null;
      fillTelemetryComplete: boolean;
      openedAt: Date | null;
      closedAt: Date | null;
      regime: string;
      decisionCreatedAt: Date;
    }>>`
      SELECT d.decision_status AS "decisionStatus", d.execution_status AS "executionStatus",
        d.paper_position_id AS "paperPositionId", p.status AS "positionStatus",
        p.realized_return_pct AS "realizedReturnPercent", p.realized_pnl_usd AS "realizedPnlUsd",
        p.max_drawdown_percent AS "maxDrawdownPercent", p.max_gain_percent AS "maxGainPercent",
        p.exit_reason AS "exitReason",
        NULLIF(d.evaluation_json #>> '{featureCompleteness,percent}','')::float8 AS "featureCompletenessPercent",
        CASE WHEN p.id IS NULL THEN false ELSE
          EXISTS (SELECT 1 FROM paper_fills bf WHERE bf.paper_position_id=p.id AND bf.side='BUY') AND
          EXISTS (SELECT 1 FROM paper_fills sf WHERE sf.paper_position_id=p.id AND sf.side='SELL') END AS "fillTelemetryComplete",
        p.initial_position_size_usd AS "initialPositionSizeUsd", p.opened_at AS "openedAt",
        COALESCE(p.closed_at, p.exit_ts, p.updated_at) AS "closedAt",
        COALESCE((SELECT sum(COALESCE(f.fee_usd,0) + COALESCE(f.network_fee_usd,0) +
          COALESCE(f.routing_fee_usd,0)) FROM paper_fills f WHERE f.paper_position_id=p.id),0) AS "executionCostUsd",
        COALESCE((SELECT jsonb_agg(jsonb_build_object(
          'at', f.filled_at, 'side', f.side, 'fillSizeUsd', f.fill_size_usd,
          'feeUsd', COALESCE(f.fee_usd,0), 'networkFeeUsd', COALESCE(f.network_fee_usd,0),
          'routingFeeUsd', COALESCE(f.routing_fee_usd,0)) ORDER BY f.filled_at)
          FROM paper_fills f WHERE f.paper_position_id=p.id), '[]'::jsonb) AS "fillsJson",
        d.created_at AS "decisionCreatedAt",
        concat_ws(':', d.evaluation_json #>> '{regimes,sol}', d.evaluation_json #>> '{regimes,memeMarket}',
          d.evaluation_json #>> '{regimes,token}') AS regime
      FROM v5_paper_decisions d
      LEFT JOIN paper_positions p ON p.id = d.paper_position_id
      WHERE d.strategy_config_version_id = ${shadow.id}::uuid
        AND d.identity_complete=true
        AND d.decision_schema_version=${identity.decisionSchemaVersion}
        AND d.strategy_hash=${identity.strategyHash}
      ORDER BY d.created_at DESC
      LIMIT 5000
    `;
    const independentCompleted = independentRows.filter((row) =>
      row.paperPositionId && row.positionStatus && !["OPEN", "PARTIALLY_CLOSED"].includes(row.positionStatus)
    );
    const value = (input: number | { toString(): string } | null) => input === null ? 0 : Number(input.toString());
    const cohortStartedAt = independentRows.length
      ? independentRows.reduce((earliest, row) => row.decisionCreatedAt < earliest ? row.decisionCreatedAt : earliest, independentRows[0].decisionCreatedAt)
      : new Date();
    const v3ControlRows = await prisma.$queryRaw<Array<{
      realizedReturnPercent: number | { toString(): string } | null;
      realizedPnlUsd: number | { toString(): string } | null;
      maxDrawdownPercent: number | { toString(): string } | null;
      maxGainPercent: number | { toString(): string } | null;
      positionId: string;
      initialPositionSizeUsd: number | { toString(): string } | null;
      executionCostUsd: number | { toString(): string } | null;
      fillsJson: unknown;
      openedAt: Date;
      closedAt: Date;
    }>>`
      SELECT p.id AS "positionId", p.realized_return_pct AS "realizedReturnPercent", p.realized_pnl_usd AS "realizedPnlUsd",
        p.max_drawdown_percent AS "maxDrawdownPercent", p.max_gain_percent AS "maxGainPercent",
        p.initial_position_size_usd AS "initialPositionSizeUsd", p.opened_at AS "openedAt",
        COALESCE(p.closed_at,p.exit_ts,p.updated_at) AS "closedAt",
        COALESCE((SELECT sum(COALESCE(f.fee_usd,0) + COALESCE(f.network_fee_usd,0) +
          COALESCE(f.routing_fee_usd,0)) FROM paper_fills f WHERE f.paper_position_id=p.id),0) AS "executionCostUsd"
        ,COALESCE((SELECT jsonb_agg(jsonb_build_object(
          'at', f.filled_at, 'side', f.side, 'fillSizeUsd', f.fill_size_usd,
          'feeUsd', COALESCE(f.fee_usd,0), 'networkFeeUsd', COALESCE(f.network_fee_usd,0),
          'routingFeeUsd', COALESCE(f.routing_fee_usd,0)) ORDER BY f.filled_at)
          FROM paper_fills f WHERE f.paper_position_id=p.id), '[]'::jsonb) AS "fillsJson"
      FROM paper_positions p
      WHERE strategy_lane = 'V3'
        AND status NOT IN ('OPEN', 'PARTIALLY_CLOSED')
        AND COALESCE(closed_at, updated_at) >= ${cohortStartedAt}
    `;
    const summarizePaperResults = (rows: Array<{
      realizedReturnPercent: number | { toString(): string } | null;
      realizedPnlUsd: number | { toString(): string } | null;
      maxDrawdownPercent: number | { toString(): string } | null;
      maxGainPercent: number | { toString(): string } | null;
    }>) => {
      const returns = rows.map((row) => value(row.realizedReturnPercent));
      const sorted = [...returns].sort((a, b) => a - b);
      const median = sorted.length ? (sorted.length % 2
        ? sorted[Math.floor(sorted.length / 2)]
        : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2) : 0;
      const captured = rows.filter((row) => value(row.maxGainPercent) > 0).map((row) =>
        value(row.realizedReturnPercent) / value(row.maxGainPercent) * 100
      );
      return {
        completedTrades: rows.length,
        expectancyPercent: returns.length ? returns.reduce((sum, result) => sum + result, 0) / returns.length : 0,
        medianReturnPercent: median,
        totalProfitUsd: rows.reduce((sum, row) => sum + value(row.realizedPnlUsd), 0),
        maximumDrawdownPercent: rows.length ? Math.min(...rows.map((row) => value(row.maxDrawdownPercent))) : 0,
        severeLossRatePercent: returns.length ? returns.filter((result) => result <= -20).length / returns.length * 100 : 0,
        winRatePercent: returns.length ? returns.filter((result) => result > 0).length / returns.length * 100 : 0,
        averageProfitRetentionPercent: captured.length
          ? captured.reduce((sum, result) => sum + result, 0) / captured.length : 0
      };
    };
    const independentMetrics = summarizePaperResults(independentCompleted);
    const v3ControlMetrics = summarizePaperResults(v3ControlRows);
    const fills = (raw: unknown): NonNullable<import("./cashWeightedPortfolioService.js").CashWeightedTrade["fills"]> => Array.isArray(raw) ? raw.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const value = item as Record<string, unknown>;
      const side = value.side === "BUY" || value.side === "SELL" ? value.side : null;
      const at = new Date(String(value.at ?? ""));
      if (!side || Number.isNaN(at.getTime())) return [];
      return [{ at, side: side as "BUY" | "SELL", fillSizeUsd: Number(value.fillSizeUsd ?? 0), feeUsd: Number(value.feeUsd ?? 0),
        networkFeeUsd: Number(value.networkFeeUsd ?? 0), routingFeeUsd: Number(value.routingFeeUsd ?? 0) }];
    }) : [];
    const independentCashWeighted = evaluateCashWeightedPortfolio(independentCompleted.flatMap((row) =>
      row.paperPositionId && row.openedAt && row.closedAt ? [{
        positionId: row.paperPositionId,
        openedAt: row.openedAt,
        closedAt: row.closedAt,
        initialPositionSizeUsd: value(row.initialPositionSizeUsd),
        realizedPnlUsd: value(row.realizedPnlUsd),
        executionCostUsd: value(row.executionCostUsd),
        fills: fills(row.fillsJson)
      }] : []
    ), 250, { maximumOpenPositions: 5, maximumExposureUsd: 100 });
    const v3CashWeighted = evaluateCashWeightedPortfolio(v3ControlRows.map((row) => ({
      positionId: row.positionId,
      openedAt: row.openedAt,
      closedAt: row.closedAt,
      initialPositionSizeUsd: value(row.initialPositionSizeUsd),
      realizedPnlUsd: value(row.realizedPnlUsd),
      executionCostUsd: value(row.executionCostUsd),
      fills: fills(row.fillsJson)
    })), 250, { maximumOpenPositions: 5, maximumExposureUsd: 100 });
    const independentByRegime = [...new Set(independentCompleted.map((row) => row.regime || "UNKNOWN"))].map((name) => ({
      regime: name,
      metrics: summarizePaperResults(independentCompleted.filter((row) => (row.regime || "UNKNOWN") === name))
    }));
    const adequatelySampledIndependentRegimes = independentByRegime.filter((item) => item.metrics.completedTrades >= MIN_COMPARABLE_TRADES_PER_REGIME);
    const independentRegimeGatePassed = adequatelySampledIndependentRegimes.length > 0 &&
      adequatelySampledIndependentRegimes.every((item) =>
        item.metrics.expectancyPercent > 0 && item.metrics.medianReturnPercent > 0
      );
    const featureCompleteCount = independentCompleted.filter((row) => (row.featureCompletenessPercent ?? 0) >= 70).length;
    const fillCompleteCount = independentCompleted.filter((row) => row.fillTelemetryComplete).length;
    const liquidityCollapseCount = independentCompleted.filter((row) => row.exitReason === "LIQUIDITY_COLLAPSE").length;
    const independentReadyForReview =
      independentCompleted.length >= 25 &&
      independentMetrics.expectancyPercent > 0 &&
      independentMetrics.medianReturnPercent > 0 &&
      independentMetrics.expectancyPercent > v3ControlMetrics.expectancyPercent &&
      independentMetrics.medianReturnPercent > v3ControlMetrics.medianReturnPercent &&
      independentMetrics.totalProfitUsd > v3ControlMetrics.totalProfitUsd &&
      independentMetrics.maximumDrawdownPercent > v3ControlMetrics.maximumDrawdownPercent &&
      independentMetrics.severeLossRatePercent <= v3ControlMetrics.severeLossRatePercent;
    const cashWeightedPromotionGate = independentCashWeighted.completedTrades >= 25 &&
      independentCashWeighted.netProfitUsd > 0 &&
      independentCashWeighted.netProfitUsd > v3CashWeighted.netProfitUsd &&
      independentCashWeighted.maximumEquityDrawdownPercent > v3CashWeighted.maximumEquityDrawdownPercent;
    const all = (await shadowStrategyResultRepository.list(500))
      .filter((result) => result.shadowConfigVersionId === shadow.id);
    const completed = all.filter((result) => result.actualOutcomeIfAvailable !== null);
    const accepted = completed.filter((result) => result.shadowWouldBuy);
    const activeOutcomes: ComparableOutcome[] = completed.map((result) => ({
      finalReturnPercent: Number(result.estimatedDifference?.actualFinalReturnPercent ?? 0),
      maxDrawdownPercent: Number(result.estimatedDifference?.actualMaxDrawdownPercent ?? 0),
      executionCostPercent: Number(result.estimatedDifference?.actualExecutionCostPercent ?? 0),
      regime: regime(result)
    }));
    const selectedOutcomes: ComparableOutcome[] = accepted.map((result) => ({
      finalReturnPercent: Number(result.estimatedDifference?.actualFinalReturnPercent ?? 0),
      maxDrawdownPercent: Number(result.estimatedDifference?.actualMaxDrawdownPercent ?? 0),
      executionCostPercent: Number(result.estimatedDifference?.actualExecutionCostPercent ?? 0),
      regime: regime(result)
    }));
    const selection = evaluateEntryChallengerPromotion(activeOutcomes, selectedOutcomes);
    const trials = await shadowExitTrialRepository.completed(5_000);
    const acceptedPositionIds = new Set(independentCompleted.flatMap((row) =>
      row.paperPositionId ? [row.paperPositionId] : []
    ));
    const parityTrials = trials.filter((trial) =>
      trial.strategyName === NO_OP_PARITY_STRATEGY &&
      trial.replayVersion === EXIT_REPLAY_VERSION &&
      acceptedPositionIds.has(trial.paperPositionId)
    );
    const parityValidCount = parityTrials.filter((trial) =>
      Math.abs((trial.shadowNetReturnPercent ?? 0) - (trial.activeNetReturnPercent ?? 0)) <= 0.5
    ).length;
    const prospectiveReplayParityPercent = independentCompleted.length
      ? parityValidCount / independentCompleted.length * 100 : null;
    const combinedExitByPosition = new Map(trials
      .filter((trial) => trial.strategyName === V5_COMBINED_EXIT_STRATEGY && trial.replayVersion === EXIT_REPLAY_VERSION)
      .map((trial) => [trial.paperPositionId, trial]));
    const independentExitReplayCount = [...acceptedPositionIds]
      .filter((positionId) => combinedExitByPosition.has(positionId)).length;
    const independentReplayCoverageComplete = independentCompleted.length > 0 &&
      independentExitReplayCount === independentCompleted.length;
    const compositeByPosition = new Map<string, ComparableOutcome>();
    for (const result of accepted) {
      if (!result.paperPositionId) continue;
      const trial = combinedExitByPosition.get(result.paperPositionId);
      if (!trial || trial.shadowNetReturnPercent === null) continue;
      compositeByPosition.set(result.paperPositionId, {
        finalReturnPercent: trial.shadowNetReturnPercent,
        maxDrawdownPercent: trial.shadowMaxDrawdownPercent ??
          Number(result.estimatedDifference?.actualMaxDrawdownPercent ?? 0),
        executionCostPercent: trial.shadowExecutionCostPercent,
        regime: regime(result)
      });
    }
    const compositeOutcomes = [...compositeByPosition.values()];
    const activePortfolio = activeOutcomes;
    const compositePortfolio = completed.map((result) => {
      if (!result.shadowWouldBuy) return {
        finalReturnPercent: 0,
        maxDrawdownPercent: 0,
        executionCostPercent: 0,
        regime: regime(result)
      };
      return result.paperPositionId ? compositeByPosition.get(result.paperPositionId) ?? {
        finalReturnPercent: 0,
        maxDrawdownPercent: 0,
        executionCostPercent: 0,
        regime: regime(result)
      } : {
        finalReturnPercent: 0,
        maxDrawdownPercent: 0,
        executionCostPercent: 0,
        regime: regime(result)
      };
    });
    const compositePolicy = evaluateEntryChallengerPromotion(activePortfolio, compositePortfolio);
    const regimes = [...new Set(compositeOutcomes.map((outcome) => outcome.regime))].map((name) => ({
      regime: name,
      metrics: evaluateEntryChallengerPromotion(
        selectedOutcomes.filter((outcome) => outcome.regime === name),
        compositeOutcomes.filter((outcome) => outcome.regime === name)
      ).challengerMetrics
    }));
    const adequatelySampledRegimes = regimes.filter((item) => item.metrics.count >= MIN_COMPARABLE_TRADES_PER_REGIME);
    const replayCoverageComplete = independentReplayCoverageComplete;
    const promotionAllowed =
      independentCompleted.length >= MIN_COMPARABLE_TRADES &&
      replayCoverageComplete &&
      independentReadyForReview &&
      independentRegimeGatePassed &&
      cashWeightedPromotionGate &&
      prospectiveReplayParityPercent !== null && prospectiveReplayParityPercent >= 95 &&
      featureCompleteCount === independentCompleted.length &&
      fillCompleteCount === independentCompleted.length &&
      liquidityCollapseCount === 0;
    return {
      status: promotionAllowed ? "READY_FOR_MANUAL_REVIEW" : "SHADOW_TESTING",
      shadowConfig: shadow,
      independentPaperLane: {
        enabled: true,
        accountName: V5_PAPER_ACCOUNT_NAME,
        startingBalanceUsd: 250,
        evaluated: cohortFunnelRows.length,
        wouldBuy: cohortFunnelRows.filter((row) => row.decisionStatus === "WOULD_BUY").length,
        filled: cohortFunnelRows.filter((row) => row.executionStatus === "FILLED").length,
        openPositions: independentRows.filter((row) => ["OPEN", "PARTIALLY_CLOSED"].includes(row.positionStatus ?? "")).length,
        completedTrades: independentCompleted.length,
        metrics: independentMetrics,
        cashWeightedPortfolio: independentCashWeighted,
        v3SamePeriodControl: v3ControlMetrics,
        v3CashWeightedControl: v3CashWeighted,
        byRegime: independentByRegime,
        readyForManualReview: independentReadyForReview && promotionAllowed,
        cashWeightedPromotionGate,
        switchAutomatically: false,
        promotionSampleTarget: { earlyReview: 25, preferredReview: 50 },
        realTradingEnabled: false
        ,evidenceSchema: identity
        ,historicalAuditOnlyDecisions: historicalIdentityRows[0]?.count ?? 0
        ,featureCompleteness: { minimumPercent: 70, complete: featureCompleteCount, total: independentCompleted.length }
        ,fillTelemetryCompleteness: { complete: fillCompleteCount, total: independentCompleted.length }
        ,liquidityCollapseLosses: liquidityCollapseCount
        ,prospectiveReplayParity: {
          valid: parityValidCount,
          requiredPositions: independentCompleted.length,
          percent: prospectiveReplayParityPercent,
          targetPercent: 95
        }
        ,exitReplayCompleteness: { complete: independentExitReplayCount, total: independentCompleted.length }
        ,regimePromotionGate: {
          passed: independentRegimeGatePassed,
          minimumTradesPerRegime: MIN_COMPARABLE_TRADES_PER_REGIME,
          adequatelySampledRegimes: adequatelySampledIndependentRegimes.map((item) => item.regime)
        }
      },
      funnel: {
        evaluated: cohortFunnelRows.length,
        completedOpportunities: independentCompleted.length,
        accepted: cohortFunnelRows.filter((row) => row.decisionStatus === "WOULD_BUY").length,
        acceptedCompleted: independentCompleted.length,
        rejected: cohortFunnelRows.filter((row) => row.decisionStatus !== "WOULD_BUY").length,
        exitReplaysCompleted: independentExitReplayCount
      },
      selectionMetrics: selection.challengerMetrics,
      compositePolicyMetrics: compositePolicy.challengerMetrics,
      activePolicyMetrics: compositePolicy.activeMetrics,
      replayCoverageComplete,
      measuredRegimes: regimes,
      requiredAcceptedTrades: MIN_COMPARABLE_TRADES,
      preferredAcceptedTrades: 50,
      promotionAllowed,
      automaticPromotionEnabled: false
      ,prospectivePredictionResearch
    };
  }
};
