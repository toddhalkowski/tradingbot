import { createHash } from "node:crypto";
import { prisma } from "../../db/client.js";
import { buySignalRepository } from "../../db/repositories/buySignalRepository.js";
import { strategyConfigVersionRepository } from "../../db/repositories/strategyConfigVersionRepository.js";
import type { BuySignalEvaluation } from "../buyStrategy/types.js";
import { buildV5LiquidityControlEvidence } from "./v5LiquidityControlEvidenceService.js";
import { onChainOwnershipRiskService } from "../buyStrategy/onChainOwnershipRiskService.js";
import { paperAccountService } from "../paperTrading/paperAccountService.js";
import { paperBuyExecutionService } from "../paperTrading/paperBuyExecutionService.js";
import { selectV8EarlyExitPlan, V8_EXIT_POLICY_SCHEMA_VERSION, V8_EXIT_TEMPLATE_VALUES } from "../paperTrading/v8EarlyExitPlanService.js";

export const V8_RELEASE_KEY = "v8-quality-recovery-paper-v1";
export const V8_DECISION_SCHEMA_VERSION = "v8-quality-recovery-v1";
export const V8_PAPER_ACCOUNT_NAME = "V8 Optimized Paper Account";
const MIN_MARKET_CAP_USD = 40_000;
const MAX_MARKET_CAP_USD = 100_000;
const MIN_LIQUIDITY_TO_MARKET_CAP = 0.10;
const MIN_POSITION_USD = 5;
const MAX_POSITION_USD = 20;

export type V8LaunchStage = "NEWLY_ACTIVE" | "BONDING_CURVE_EXPANSION" | "GRADUATING" |
  "POST_GRADUATION_BREAKOUT" | "HEALTHY_EARLY_TREND" | "EXHAUSTED_PUMP" |
  "DISTRIBUTION" | "LIQUIDITY_FAILURE";

function hash(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

async function ensureConfig() {
  const configs = await strategyConfigVersionRepository.list(100);
  const existing = configs.find((item) => item.configJson.releaseKey === V8_RELEASE_KEY);
  if (existing) return existing;
  const active = await strategyConfigVersionRepository.ensureActiveDefault();
  return strategyConfigVersionRepository.createDraft({
    name: "V8 Low-Cap Challenger",
    description: "Prospective V8 quality-recovery cohort with early warm-up coverage and evidence-calibrated momentum profiles.",
    configJson: {
      releaseKey: V8_RELEASE_KEY,
      decisionSchemaVersion: V8_DECISION_SCHEMA_VERSION,
      paperOnly: true,
      automaticPromotionEnabled: false,
      independentPaperAccount: V8_PAPER_ACCOUNT_NAME,
      entryRules: {
        minimumMarketCapUsd: MIN_MARKET_CAP_USD,
        maximumMarketCapUsd: MAX_MARKET_CAP_USD,
        minimumLiquidityToMarketCapRatio: MIN_LIQUIDITY_TO_MARKET_CAP,
        preferredAgeMinutes: [15, 180],
        maximumNormalAgeMinutes: 720,
        minimumSnapshots: 4,
        constructiveLaunchStagesOnly: true,
        entryProfiles: ["ORGANIC_EXPANSION", "STEADY_PRESSURE", "CONTROLLED_ACCELERATION"],
        organicAndAccelerationMinimumBuyPressure: 0.70,
        organicMaximumPriceAcceleration: 12,
        exploratoryNearMatch: { enabled: true, maximumMissedProfileConditions: 1, fixedPositionUsd: 5,
          safetyGatesMayBeBypassed: false },
        fullWindowWorstFiveMinutePercent: -10,
        unknownOwnershipMinimumLiquidityUsd: 18_000,
        maximumFiveMinuteGainPercent: 80,
        maximumFiveMinuteLossPercent: -12,
        optionalHeliusAndSocialEvidence: true,
        independentFromV3AndV7: true
      },
      positionRules: {
        minimumPositionUsd: MIN_POSITION_USD,
        maximumPositionUsd: MAX_POSITION_USD,
        liquidityAdjusted: true,
        incompleteOwnershipEvidenceCapUsd: MIN_POSITION_USD,
        noDailyBuyLimit: true
      },
      exitPolicy: {
        schemaVersion: V8_EXIT_POLICY_SCHEMA_VERSION,
        templates: V8_EXIT_TEMPLATE_VALUES,
        moonbagEnabled: false
      },
      promotionRequirements: {
        minimumCompletedTrades: 25,
        preferredCompletedTrades: 50,
        positiveExpectancyAfterCosts: true,
        positiveMedianReturn: true,
        positiveCashWeightedPortfolioProfit: true,
        lowerSevereLossRateThanV3: true,
        manualApprovalRequired: true
      }
    },
    source: "operator_shadow",
    createdFromVersionId: active.id,
    createdReason: "Separated the quality-recovery cohort after V8-v6 lost $10.23 across 16 completed trades; weak/high-acceleration expansion entries produced the clearest avoidable losses.",
    status: "SHADOW_TESTING"
  });
}

function estimateV8Execution(input: BuySignalEvaluation, requestedPositionUsd: number) {
  const liquidity = Math.max(input.pair.liquidityUsd ?? 0, 1);
  const positionUsd = Math.max(MIN_POSITION_USD, Math.min(MAX_POSITION_USD, requestedPositionUsd));
  const impactPercent = positionUsd / Math.max(liquidity / 2, 1) * 100;
  const volatilityPercent = Math.min(10, Math.abs(input.pair.priceChange5m) * 0.08);
  const networkPercent = 0.02 / Math.max(positionUsd, 1) * 100;
  const roundTripCostPercent = 2.2 + impactPercent * 3 + volatilityPercent + networkPercent;
  return { positionUsd, impactPercent, roundTripCostPercent,
    quoteFresh: (input.pair.observedAtMs ?? Date.now()) >= Date.now() - 30_000,
    costWithinLimit: roundTripCostPercent <= 10,
    realisticExitLiquidity: liquidity >= 4_000 };
}

export function classifyV8LaunchStage(input: BuySignalEvaluation): V8LaunchStage {
  const pair = input.pair;
  const intel = input.marketIntelligence;
  const age = pair.pairCreatedAt ? Math.max(0, (Date.now() - pair.pairCreatedAt.getTime()) / 60_000) : null;
  const liquidityChange = intel.recentLiquidityChangePercent;
  const volumeRetention = intel.recentVolumeRetentionRatio;
  if ((liquidityChange != null && liquidityChange <= -10) || intel.regime === "LIQUIDITY_COLLAPSE") return "LIQUIDITY_FAILURE";
  if (pair.priceChange5m > 80 || (pair.priceChange5m > 60 && (volumeRetention ?? 1) < 0.65)) return "EXHAUSTED_PUMP";
  if (intel.buyPressure < 0.45 || intel.regime === "DISTRIBUTION" ||
    ((intel.priceAcceleration ?? 0) < -5 && pair.sells5m > pair.buys5m)) return "DISTRIBUTION";
  if (age !== null && age < 15) return "NEWLY_ACTIVE";
  const dexId = `${pair.dexId ?? ""}`.toLowerCase();
  if (dexId.includes("pump") && age !== null && age <= 180 && (pair.liquidityUsd ?? 0) < 10_000) return "BONDING_CURVE_EXPANSION";
  if (dexId.includes("pump") && (pair.liquidityUsd ?? 0) >= 10_000 && age !== null && age <= 180) return "GRADUATING";
  if (age !== null && age <= 360 && pair.priceChange5m >= 2 && intel.buyPressure >= 0.58) return "POST_GRADUATION_BREAKOUT";
  return "HEALTHY_EARLY_TREND";
}

export function evaluateV8EarlyMeme(input: BuySignalEvaluation) {
  const marketCap = input.pair.marketCap ?? input.pair.fdv ?? 0;
  const liquidityUsd = input.pair.liquidityUsd ?? 0;
  const ratio = marketCap > 0 ? liquidityUsd / marketCap : 0;
  const volumeToLiquidity = liquidityUsd > 0 ? input.pair.volume5m / liquidityUsd : 0;
  const volumeToMarketCap = marketCap > 0 ? input.pair.volume5m / marketCap : 0;
  const transactionCount = input.pair.buys5m + input.pair.sells5m;
  const intel = input.marketIntelligence;
  const ageMinutes = input.pair.pairCreatedAt
    ? Math.max(0, (Date.now() - input.pair.pairCreatedAt.getTime()) / 60_000) : null;
  const stage = classifyV8LaunchStage(input);
  const participants = intel.actualUniqueParticipants5m;
  const participantEvidenceUsable = participants !== null && participants > 0;
  const combinedCollapseRiskShadow = ageMinutes !== null && ageMinutes < 180 && ratio < 0.15 && volumeToLiquidity >= 0.40;
  const worstFiveMinute = intel.fullWindowWorstPriceChange5m ?? input.pair.priceChange5m;
  const positivePressureObservations = intel.recentPositiveBuyPressureObservations ?? 0;
  const profileChecks = {
    ORGANIC_EXPANSION: {
      meaningfulVolumeToLiquidity: volumeToLiquidity >= 0.35,
      meaningfulVolumeToMarketCap: volumeToMarketCap >= 0.08,
      broadTransactions: transactionCount >= 120,
      liquidityGrowing: (intel.recentLiquidityChangePercent ?? -100) >= 3,
      volumeSustained: (intel.recentVolumeRetentionRatio ?? 0) >= 0.75,
      strongBuyPressure: intel.buyPressure >= 0.70,
      accelerationControlled: (intel.priceAcceleration ?? -100) >= -4 && (intel.priceAcceleration ?? 100) <= 12,
      pressureObservedTwice: positivePressureObservations >= 2,
      cleanConfirmationWindow: worstFiveMinute >= -10
    },
    STEADY_PRESSURE: {
      activeButNotExhausted: volumeToLiquidity >= 0.04 && volumeToLiquidity <= 0.45,
      minimumTransactions: transactionCount >= 40,
      strongBuyPressure: intel.buyPressure >= 0.62,
      liquidityNonDeclining: (intel.recentLiquidityChangePercent ?? -100) >= 0,
      volumeSustained: (intel.recentVolumeRetentionRatio ?? 0) >= 0.70,
      accelerationControlled: (intel.priceAcceleration ?? -100) >= -4 && (intel.priceAcceleration ?? 100) <= 12,
      pressureObservedTwice: positivePressureObservations >= 2,
      cleanConfirmationWindow: worstFiveMinute >= -10,
      shallowLiquidityDrawdown: (intel.fullWindowMaxLiquidityDrawdownPercent ?? 0) > -8
    },
    CONTROLLED_ACCELERATION: {
      meaningfulVolumeToLiquidity: volumeToLiquidity >= 0.20,
      meaningfulVolumeToMarketCap: volumeToMarketCap >= 0.05,
      broadTransactions: transactionCount >= 100,
      strongBuyPressure: intel.buyPressure >= 0.70,
      liquidityGrowing: (intel.recentLiquidityChangePercent ?? -100) >= 2,
      volumeSustained: (intel.recentVolumeRetentionRatio ?? 0) >= 0.75,
      accelerationPositiveButControlled: (intel.priceAcceleration ?? -100) >= 0 && (intel.priceAcceleration ?? 100) <= 15,
      pressureObservedTwice: positivePressureObservations >= 2,
      cleanConfirmationWindow: worstFiveMinute >= -10,
      shallowLiquidityDrawdown: (intel.fullWindowMaxLiquidityDrawdownPercent ?? 0) > -8
    }
  };
  const profileMisses = Object.fromEntries(Object.entries(profileChecks).map(([name, values]) =>
    [name, Object.entries(values).filter(([, passed]) => !passed).map(([condition]) => condition)]));
  const organicExpansion = profileMisses.ORGANIC_EXPANSION.length === 0;
  const steadyPressure = profileMisses.STEADY_PRESSURE.length === 0;
  const controlledAcceleration = profileMisses.CONTROLLED_ACCELERATION.length === 0;
  const selectedCompleteProfile = organicExpansion ? "ORGANIC_EXPANSION" : steadyPressure ? "STEADY_PRESSURE"
    : controlledAcceleration ? "CONTROLLED_ACCELERATION" : null;
  const closestProfile = Object.entries(profileMisses).sort((left, right) => left[1].length - right[1].length)[0];
  const exploratoryEligibleMisses = new Set([
    "volumeSustained", "meaningfulVolumeToLiquidity", "meaningfulVolumeToMarketCap",
    "broadTransactions", "liquidityGrowing", "activeButNotExhausted"
  ]);
  const exceptionalNearMatch = selectedCompleteProfile === null && closestProfile[1].length === 1 &&
    exploratoryEligibleMisses.has(closestProfile[1][0]) &&
    marketCap >= MIN_MARKET_CAP_USD && marketCap <= MAX_MARKET_CAP_USD && liquidityUsd >= 18_000 &&
    transactionCount >= 150 && volumeToLiquidity >= 0.25 && volumeToMarketCap >= 0.06 &&
    intel.buyPressure >= 0.70 && positivePressureObservations >= 2 &&
    (intel.recentLiquidityChangePercent ?? -100) >= 0 && (intel.recentVolumeRetentionRatio ?? 0) >= 0.70 &&
    worstFiveMinute >= -10;
  const selectedProfile = selectedCompleteProfile ?? (exceptionalNearMatch ? "EXPLORATORY_NEAR_MATCH" : "NONE");
  const desiredPositionUsd = exceptionalNearMatch ? MIN_POSITION_USD
    : selectedCompleteProfile === "ORGANIC_EXPANSION"
      ? liquidityUsd >= 20_000 && transactionCount >= 300 && (intel.recentVolumeRetentionRatio ?? 0) >= 0.95 &&
        (intel.priceAcceleration ?? -100) >= 0 && (intel.priceAcceleration ?? 100) <= 10 ? 20
        : liquidityUsd >= 18_000 && transactionCount >= 250 && (intel.recentVolumeRetentionRatio ?? 0) >= 0.90 ? 15 : 10
      : selectedCompleteProfile === "CONTROLLED_ACCELERATION" && liquidityUsd >= 20_000 && transactionCount >= 250 ? 15
        : selectedCompleteProfile === "STEADY_PRESSURE" && liquidityUsd >= 20_000 && intel.buyPressure >= 0.68 ? 10
          : MIN_POSITION_USD;
  const execution = estimateV8Execution(input, desiredPositionUsd);
  const constructiveStages: V8LaunchStage[] = ["BONDING_CURVE_EXPANSION", "GRADUATING", "POST_GRADUATION_BREAKOUT", "HEALTHY_EARLY_TREND"];
  const minimumConfirmationSpanMinutes = 6;
  const timeDistinctConfirmation = (intel.recentWindowSampleCount ?? 0) >= 4 &&
    (intel.recentObservationSpanMinutes ?? 0) >= minimumConfirmationSpanMinutes;
  const checks = {
    fourSnapshots: (intel.recentWindowSampleCount ?? 0) >= 4,
    timeDistinctConfirmation,
    ageKnownAndTradable: ageMinutes !== null && ageMinutes >= 15 && ageMinutes <= 720,
    marketCapBand: marketCap >= MIN_MARKET_CAP_USD && marketCap <= MAX_MARKET_CAP_USD,
    relativeLiquidity: ratio >= MIN_LIQUIDITY_TO_MARKET_CAP,
    independentlyQualifiedEntryProfile: selectedCompleteProfile !== null || exceptionalNearMatch,
    constructiveLaunchStage: constructiveStages.includes(stage),
    noActiveCrash: input.pair.priceChange5m >= -12,
    noVerticalExhaustion: input.pair.priceChange5m <= 80,
    liquidityStable: intel.recentLiquidityChangePercent != null && intel.recentLiquidityChangePercent >= 0,
    volumeNotExhausted: intel.recentVolumeRetentionRatio != null && intel.recentVolumeRetentionRatio >= 0.5,
    priceNotDeceleratingSharply: intel.priceAcceleration === null || intel.priceAcceleration >= -5,
    flowNotSuspicious: intel.flowQuality !== "suspicious",
    participantBreadthWhenMeasured: !participantEvidenceUsable || participants >= 3,
    noConfirmedCreatorRisk: input.risk.creatorRisk !== "HIGH",
    noConfirmedConnectedWalletRisk: input.risk.connectedWalletRisk !== "HIGH",
    noDuplicateIdentityRisk: !input.risk.duplicateIdentityRisk,
    fullWindowLiquidityStable: (intel.fullWindowMaxLiquidityDrawdownPercent ?? 0) > -10,
    noCrashRecoveryCooldown: !intel.crashRecoveryCooldownActive,
    noLaneRebuyBlock: !input.risk.rebuyBlockReason,
    marketNotRiskOff: intel.solRegime !== "RISK_OFF" && intel.memeMarketRegime !== "RISK_OFF",
    quoteFresh: execution.quoteFresh,
    executionCostAcceptable: execution.costWithinLimit && execution.roundTripCostPercent <= 8,
    realisticExitLiquidity: execution.realisticExitLiquidity
  };
  const failed = Object.entries(checks).filter(([, passed]) => !passed).map(([key]) => key);
  const pendingReasons = [
    (intel.recentWindowSampleCount ?? 0) < 4 ? "needs_four_distinct_market_snapshots" : null,
    (intel.recentWindowSampleCount ?? 0) >= 4 && !timeDistinctConfirmation
      ? "needs_minimum_confirmation_span" : null,
    ageMinutes !== null && ageMinutes < 15 ? "minimum_launch_observation_period" : null,
    intel.recentLiquidityChangePercent === null ? "needs_liquidity_trend" : null,
    intel.recentVolumeRetentionRatio === null ? "needs_volume_trend" : null
  ].filter((value): value is string => Boolean(value));
  const hardFailures = failed.filter((name) => ![
    "fourSnapshots", "timeDistinctConfirmation", "ageKnownAndTradable", "liquidityStable", "volumeNotExhausted"
  ].includes(name) || pendingReasons.length === 0);
  const evaluationStatus = pendingReasons.length && hardFailures.length === 0 ? "PENDING_CONFIRMATION" : failed.length ? "REJECTED" : "WOULD_BUY";
  return {
    decisionSchemaVersion: V8_DECISION_SCHEMA_VERSION,
    checks,
    failed,
    pendingReasons,
    evaluationStatus,
    passed: evaluationStatus === "WOULD_BUY",
    v8Score: Math.max(0, Math.min(100, 100 - failed.length * 7 + (stage === "POST_GRADUATION_BREAKOUT" ? 5 : 0))),
    launchStage: stage,
    execution,
    positionSizing: { minimumUsd: MIN_POSITION_USD, maximumUsd: MAX_POSITION_USD,
      desiredUsd: desiredPositionUsd, finalUsd: execution.positionUsd,
      reason: selectedProfile },
    participantEvidence: { usable: participantEvidenceUsable, actualUniqueParticipants5m: participants,
      fallback: participantEvidenceUsable ? null : "FOUR_SNAPSHOT_DEX_PRESSURE" },
    activity: { volumeToLiquidityRatio: volumeToLiquidity, volumeToMarketCapRatio: volumeToMarketCap,
      transactionCount, buyPressure: intel.buyPressure, liquidityChangePercent: intel.recentLiquidityChangePercent,
      volumeRetentionRatio: intel.recentVolumeRetentionRatio, priceAcceleration: intel.priceAcceleration,
      distanceFromRecentHighPercent: intel.distanceFromRecentHighPercent,
      fullWindowMaxLiquidityDrawdownPercent: intel.fullWindowMaxLiquidityDrawdownPercent ?? null,
      fullWindowWorstPriceChange5m: intel.fullWindowWorstPriceChange5m ?? null,
      fullWindowPriceRangePercent: intel.fullWindowPriceRangePercent ?? null,
      fullWindowRecoveryFromLowPercent: intel.fullWindowRecoveryFromLowPercent ?? null,
      minutesSinceLastCrash: intel.minutesSinceLastCrash ?? null,
      confirmationObservationCount: intel.confirmationObservationCount ?? 0,
      confirmationSpanMinutes: intel.recentObservationSpanMinutes ?? null,
      minimumConfirmationSpanMinutes },
    entryProfile: { selected: selectedProfile, complete: selectedCompleteProfile !== null,
      exploratory: exceptionalNearMatch, closestProfile: closestProfile[0], closestProfileMisses: closestProfile[1],
      profiles: Object.fromEntries(Object.entries(profileMisses).map(([name, misses]) =>
        [name, { passed: misses.length === 0, missedConditions: misses }])),
      evidenceBasis: "V8_V5_ZERO_ACCEPTANCE_PROSPECTIVE_REPAIR" },
    collapseRiskShadow: {
      schemaVersion: "combined-collapse-risk-shadow-v1",
      flagged: combinedCollapseRiskShadow,
      strategyInfluenceAllowed: false,
      reasons: combinedCollapseRiskShadow
        ? ["PAIR_UNDER_3H", "LIQUIDITY_BELOW_15PCT_MARKET_CAP", "FIVE_MIN_VOLUME_ABOVE_40PCT_LIQUIDITY"] : []
    },
    v8Band: { marketCapUsd: marketCap, liquidityUsd, liquidityToMarketCapRatio: ratio,
      minimumMarketCapUsd: MIN_MARKET_CAP_USD, maximumMarketCapUsd: MAX_MARKET_CAP_USD,
      minimumLiquidityToMarketCapRatio: MIN_LIQUIDITY_TO_MARKET_CAP }
  };
}

export const v8LowCapChallengerService = {
  ensureConfig,

  async report() {
    const account = await paperAccountService.getOrCreateV8Account();
    const rows = await prisma.$queryRaw<Array<{
      evaluated: number; accepted: number; filled: number; failed: number;
    }>>`
      SELECT count(*)::int evaluated,
        count(*) FILTER (WHERE decision_status='WOULD_BUY')::int accepted,
        count(*) FILTER (WHERE execution_status IN ('EXECUTED','FILLED'))::int filled,
        count(*) FILTER (WHERE execution_status='FAILED')::int failed
      FROM v8_paper_decisions WHERE decision_schema_version=${V8_DECISION_SCHEMA_VERSION}
    `;
    const positions = await prisma.$queryRaw<Array<{
      completed: number; open: number; realizedPnlUsd: unknown; wins: number; severeLosses: number;
    }>>`
      SELECT count(*) FILTER (WHERE position.status NOT IN ('OPEN','PARTIALLY_CLOSED'))::int completed,
        count(*) FILTER (WHERE position.status IN ('OPEN','PARTIALLY_CLOSED'))::int open,
        COALESCE(sum(position.realized_pnl_usd),0) AS "realizedPnlUsd",
        count(*) FILTER (WHERE position.status NOT IN ('OPEN','PARTIALLY_CLOSED') AND position.realized_pnl_usd > 0)::int wins,
        count(*) FILTER (WHERE position.status NOT IN ('OPEN','PARTIALLY_CLOSED') AND position.realized_return_pct <= -30)::int "severeLosses"
      FROM paper_positions position JOIN v8_paper_decisions decision ON decision.paper_position_id=position.id
      WHERE position.paper_account_id=${account.id}::uuid AND decision.decision_schema_version=${V8_DECISION_SCHEMA_VERSION}
    `;
    const stageRows = await prisma.$queryRaw<Array<{ stage: string; evaluated: number; accepted: number }>>`
      SELECT COALESCE(evaluation_json#>>'{evaluation,launchStage}','UNKNOWN') stage,
        count(*)::int evaluated,count(*) FILTER(WHERE decision_status='WOULD_BUY')::int accepted
      FROM v8_paper_decisions WHERE decision_schema_version=${V8_DECISION_SCHEMA_VERSION}
      GROUP BY 1 ORDER BY evaluated DESC
    `;
    const outcomeRows = await prisma.$queryRaw<Array<{ measured: number; eligible: number }>>`
      SELECT count(*)::int measured,count(*) FILTER(WHERE eligible_for_learning=true)::int eligible
      FROM v8_opportunity_outcomes
    `.catch(() => [{ measured: 0, eligible: 0 }]);
    const funnel = rows[0] ?? { evaluated: 0, accepted: 0, filled: 0, failed: 0 };
    const performance = positions[0] ?? { completed: 0, open: 0, realizedPnlUsd: 0, wins: 0, severeLosses: 0 };
    return {
      releaseKey: V8_RELEASE_KEY,
      decisionSchemaVersion: V8_DECISION_SCHEMA_VERSION,
      paperOnly: true,
      marketCapBandUsd: { minimum: MIN_MARKET_CAP_USD, maximum: MAX_MARKET_CAP_USD },
      minimumLiquidityToMarketCapRatio: MIN_LIQUIDITY_TO_MARKET_CAP,
      maximumPositionUsd: MAX_POSITION_USD,
      minimumPositionUsd: MIN_POSITION_USD,
      account,
      funnel,
      launchStages: stageRows,
      prospectiveOutcomes: outcomeRows[0] ?? { measured: 0, eligible: 0 },
      performance: { ...performance, realizedPnlUsd: Number(performance.realizedPnlUsd),
        winRate: performance.completed ? performance.wins / performance.completed * 100 : 0,
        severeLossRate: performance.completed ? performance.severeLosses / performance.completed * 100 : 0 },
      promotionAllowed: false,
      requiredCompletedTrades: 25
    };
  },

  async evaluateIndependent(input: BuySignalEvaluation) {
    const config = await ensureConfig();
    const laneRiskRows = await prisma.$queryRaw<Array<{
      recentSellCount: number; recentStopLossCount6h: number; recentLossCount6h: number; recentLossCount24h: number; collapsedPairCount: number;
    }>>`
      SELECT
        count(*) FILTER (WHERE lower(token_address)=lower(${input.pair.tokenAddress}) AND strategy_lane='V8'
          AND status NOT IN ('OPEN','PARTIALLY_CLOSED')
          AND COALESCE(closed_at,exit_ts,updated_at)>=now()-interval '60 minutes')::int AS "recentSellCount",
        count(*) FILTER (WHERE lower(token_address)=lower(${input.pair.tokenAddress}) AND strategy_lane='V8'
          AND exit_reason='STOP_LOSS' AND COALESCE(closed_at,exit_ts,updated_at)>=now()-interval '6 hours')::int AS "recentStopLossCount6h",
        count(*) FILTER (WHERE lower(token_address)=lower(${input.pair.tokenAddress}) AND strategy_lane='V8'
          AND realized_pnl_usd<0 AND status NOT IN ('OPEN','PARTIALLY_CLOSED')
          AND COALESCE(closed_at,exit_ts,updated_at)>=now()-interval '6 hours')::int AS "recentLossCount6h",
        count(*) FILTER (WHERE lower(token_address)=lower(${input.pair.tokenAddress}) AND strategy_lane='V8'
          AND realized_pnl_usd<0 AND status NOT IN ('OPEN','PARTIALLY_CLOSED')
          AND COALESCE(closed_at,exit_ts,updated_at)>=now()-interval '24 hours')::int AS "recentLossCount24h",
        count(*) FILTER (WHERE lower(pair_address)=lower(${input.pair.pairAddress}) AND exit_reason='LIQUIDITY_COLLAPSE')::int AS "collapsedPairCount"
      FROM paper_positions
    `;
    const laneRisk = laneRiskRows[0] ?? { recentSellCount: 0, recentStopLossCount6h: 0, recentLossCount6h: 0, recentLossCount24h: 0, collapsedPairCount: 0 };
    const rebuyBlockReason = laneRisk.collapsedPairCount > 0 ? "LIQUIDITY_COLLAPSE_PAIR" as const
      : laneRisk.recentLossCount24h >= 2 ? "TWO_LOSSES_24H" as const
        : laneRisk.recentLossCount6h > 0 || laneRisk.recentStopLossCount6h > 0 ? "STOP_LOSS_6H" as const
          : laneRisk.recentSellCount > 0 ? "RECENT_SELL" as const : null;
    const laneInput: BuySignalEvaluation = { ...input, risk: { ...input.risk,
      rebuyBlockReason, recentSellCooldownActive: rebuyBlockReason !== null,
      recentLossCount24h: laneRisk.recentLossCount24h } };
    let evaluation = evaluateV8EarlyMeme(laneInput);
    let liquidityEvidence: Awaited<ReturnType<typeof buildV5LiquidityControlEvidence>> | null = null;
    if (evaluation.passed) {
      const needsOwnership = input.risk.creatorRisk === "UNKNOWN" || input.risk.connectedWalletRisk === "UNKNOWN";
      const onChain = needsOwnership
        ? await onChainOwnershipRiskService.inspect(input.pair.tokenAddress, input.pair.pairAddress).catch(() => null)
        : null;
      liquidityEvidence = await buildV5LiquidityControlEvidence({
        pair: input.pair, intelligence: input.marketIntelligence, risk: input.risk, onChain
      });
      if (liquidityEvidence.status === "CONFIRMED_FAILURE") {
        evaluation = { ...evaluation, passed: false, evaluationStatus: "REJECTED",
          failed: [...evaluation.failed, "confirmedLiquidityControlPassed"] };
      }
      if (liquidityEvidence.status === "UNKNOWN" && (input.pair.liquidityUsd ?? 0) < 18_000) {
        evaluation = { ...evaluation, passed: false, evaluationStatus: "REJECTED",
          failed: [...evaluation.failed, "uncertainOwnershipRequiresLiquidityFloor"] };
      }
      if (liquidityEvidence.status === "UNKNOWN" && evaluation.passed) {
        const cappedExecution = estimateV8Execution(input, MIN_POSITION_USD);
        evaluation = { ...evaluation, execution: cappedExecution,
          positionSizing: { ...evaluation.positionSizing, finalUsd: MIN_POSITION_USD,
            reason: "INCOMPLETE_OWNERSHIP_EVIDENCE_CAP" } };
      }
    }
    const exitPlan = selectV8EarlyExitPlan({
      pair: input.pair,
      intelligence: input.marketIntelligence,
      ownershipStatus: liquidityEvidence?.status ?? "UNKNOWN",
      positionUsd: evaluation.execution.positionUsd,
      roundTripCostPercent: evaluation.execution.roundTripCostPercent,
      launchStage: evaluation.launchStage
    });
    const identity = {
      decisionSchemaVersion: V8_DECISION_SCHEMA_VERSION,
      strategyHash: hash(config.configJson),
      entryRuleHash: hash(config.configJson.entryRules),
      exitPolicyHash: exitPlan.policyHash
    };
    const duplicate = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM v8_paper_decisions
      WHERE lower(token_address)=lower(${input.pair.tokenAddress})
        AND decision_schema_version=${V8_DECISION_SCHEMA_VERSION}
        AND decision_status=${evaluation.evaluationStatus}
        AND created_at >= now() - interval '15 minutes' LIMIT 1
    `;
    if (duplicate.length) return { status: "deduplicated", evaluation };
    const inserted = await prisma.$queryRaw<Array<{ id: string }>>`
      INSERT INTO v8_paper_decisions (
        strategy_config_version_id, token_address, pair_address, decision_status,
        evaluation_json, decision_schema_version, strategy_hash, entry_rule_hash, exit_policy_hash
      ) VALUES (
        ${config.id}::uuid, ${input.pair.tokenAddress}, ${input.pair.pairAddress}, ${evaluation.evaluationStatus},
        ${JSON.parse(JSON.stringify({ evaluation, identity, exitPlan, liquidityEvidence }))},
        ${V8_DECISION_SCHEMA_VERSION}, ${identity.strategyHash}, ${identity.entryRuleHash}, ${identity.exitPolicyHash}
      ) RETURNING id
    `;
    const decisionId = inserted[0].id;
    if (!evaluation.passed) return { status: evaluation.evaluationStatus, decisionId, evaluation };

    const account = await paperAccountService.getOrCreateV8Account();
    const existingPosition = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM paper_positions WHERE paper_account_id=${account.id}::uuid
        AND lower(token_address)=lower(${input.pair.tokenAddress})
        AND status IN ('OPEN','PARTIALLY_CLOSED') LIMIT 1
    `;
    if (existingPosition.length) {
      await prisma.$executeRaw`UPDATE v8_paper_decisions SET execution_status='SKIPPED_OPEN_POSITION', updated_at=now() WHERE id=${decisionId}::uuid`;
      return { status: "skipped_open_position", decisionId, evaluation };
    }
    const signal = await buySignalRepository.create({
      ...input,
      setupType: "MARKET_BREAKOUT",
      recommendation: "BUY_NOW",
      buyScore: evaluation.v8Score,
      suggestedPositionUsd: evaluation.execution.positionUsd,
      status: "preview",
      rejectionReason: null,
      signalType: "BUY_SIGNAL",
      reasons: [{ reasonType: "v8_early_meme_entry", severity: "info", message: `V8 ${evaluation.launchStage.toLowerCase()} paper entry passed independent early-launch and execution gates.` }],
      sellPlan: {
        plannedStopLossPercent: exitPlan.stopLossPercent,
        plannedTakeProfit1Percent: (exitPlan.tp1Multiple - 1) * 100,
        plannedTakeProfit1SizePercent: exitPlan.tp1SellPercent,
        plannedTakeProfit2Percent: (exitPlan.tp2Multiple - 1) * 100,
        plannedTakeProfit2SizePercent: exitPlan.tp2SellPercent,
        plannedTakeProfit3Percent: (exitPlan.tp3Multiple - 1) * 100,
        plannedTakeProfit3SizePercent: exitPlan.tp3SellPercent,
        plannedMoonbagPercent: 0
      },
      runtimeConfig: { ...input.runtimeConfig, strategyConfigVersionId: config.id,
        strategyVersion: config.version, strategyName: config.name, strategySource: config.source }
    }, { paperTradeStatus: "V8_AWAITING_EXECUTION" });
    await prisma.$executeRaw`UPDATE v8_paper_decisions SET paper_account_id=${account.id}::uuid,
      buy_signal_id=${signal.id}::uuid, execution_status='PENDING', updated_at=now() WHERE id=${decisionId}::uuid`;
    try {
      const execution = await paperBuyExecutionService.processBuySignal(signal.id, {
        lane: "V8", strategyConfigVersion: config,
        configOverrides: { minBuyScore: 0, maxDailyBuys: 0, maxPositionUsd: MAX_POSITION_USD,
          minPositionUsd: MIN_POSITION_USD, minLiquidityUsd: 4_000,
          maxOpenPositions: 5, maxTotalExposureUsd: 25,
          startingBalanceUsd: 250, stopLossPercent: exitPlan.stopLossPercent,
          emergencyStopPercent: exitPlan.emergencyStopPercent, tp1Multiple: exitPlan.tp1Multiple,
          tp1SellPercent: exitPlan.tp1SellPercent, tp2Multiple: exitPlan.tp2Multiple,
          tp2SellPercent: exitPlan.tp2SellPercent, tp3Multiple: exitPlan.tp3Multiple,
          tp3SellPercent: exitPlan.tp3SellPercent, moonbagEnabled: false, moonbagPercent: 0,
          trailingStopActivationPercent: exitPlan.trailingStopActivationPercent,
          trailingStopDistancePercent: exitPlan.trailingStopDistancePercent },
        exitPlan
      });
      const positionId = "position" in execution && execution.position ? execution.position.id : null;
      await prisma.$executeRaw`UPDATE v8_paper_decisions SET execution_status=${execution.status.toUpperCase()},
        paper_position_id=${positionId}::uuid, updated_at=now() WHERE id=${decisionId}::uuid`;
      return { status: execution.status, decisionId, evaluation, execution };
    } catch (error) {
      // The paper-entry services predate independent lanes and do not yet share one
      // Prisma transaction. Compensate atomically if a core write fails after the
      // position row is created but before its BUY fill is durably recorded. This
      // prevents an executable orphan from being monitored or included in learning.
      await prisma.$transaction(async (tx) => {
        const incomplete = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT p.id
          FROM paper_positions p
          WHERE p.buy_signal_id=${signal.id}::uuid
            AND p.paper_account_id=${account.id}::uuid
            AND p.strategy_lane='V8'
            AND NOT EXISTS (
              SELECT 1 FROM paper_fills f
              WHERE f.paper_position_id=p.id AND f.side='BUY'
            )
          FOR UPDATE
        `;
        for (const row of incomplete) {
          await tx.$executeRaw`DELETE FROM paper_positions WHERE id=${row.id}::uuid`;
        }
        await tx.$executeRaw`
          UPDATE paper_orders
          SET status='REJECTED', rejection_reason='V8 core entry persistence failed; incomplete entry rolled back.',
              position_id=NULL, updated_at=now()
          WHERE buy_signal_id=${signal.id}::uuid AND side='BUY' AND status IN ('PENDING','FILLED','PARTIALLY_FILLED')
        `;
        await tx.$executeRaw`
          UPDATE buy_signals
          SET paper_trade_status='PAPER_REJECTED', paper_position_id=NULL, updated_at=now()
          WHERE id=${signal.id}::uuid
        `;
      }).catch(() => undefined);
      await paperAccountService.getOrCreateV8Account();
      await prisma.$executeRaw`UPDATE v8_paper_decisions SET execution_status='FAILED', updated_at=now() WHERE id=${decisionId}::uuid`;
      throw error;
    }
  }
};
