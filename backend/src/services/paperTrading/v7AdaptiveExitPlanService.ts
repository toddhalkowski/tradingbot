import { createHash } from "node:crypto";
import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";
import type { MarketIntelligence } from "../buyStrategy/marketIntelligenceService.js";
import type { V5LiquidityControlEvidence } from "../learning/v5LiquidityControlEvidenceService.js";

export const V7_EXIT_POLICY_SCHEMA_VERSION = "v7-adaptive-exit-templates-v1";
export type V7ExitTemplateName = "DEFENSIVE" | "STANDARD" | "STRONG_TREND";

export type V7AdaptiveExitPlan = {
  schemaVersion: typeof V7_EXIT_POLICY_SCHEMA_VERSION;
  templateName: V7ExitTemplateName;
  policyHash: string;
  stopLossPercent: number;
  emergencyStopPercent: number;
  tp1Multiple: number;
  tp1SellPercent: number;
  tp2Multiple: number;
  tp2SellPercent: number;
  tp3Multiple: number;
  tp3SellPercent: number;
  moonbagPercent: 0;
  moonbagEnabled: false;
  trailingStopActivationPercent: number;
  trailingStopDistancePercent: number;
  failedBreakoutExitPercent: number;
  postTp1FloorPercent: number;
  liquidityDeteriorationExitPercent: number;
  selectionFactors: Record<string, unknown>;
  selectionReasons: string[];
};

type PlanValues = Omit<V7AdaptiveExitPlan,
  "schemaVersion" | "templateName" | "policyHash" | "selectionFactors" | "selectionReasons">;

export const V7_EXIT_TEMPLATE_VALUES: Record<V7ExitTemplateName, PlanValues> = {
  DEFENSIVE: {
    stopLossPercent: -15,
    emergencyStopPercent: -30,
    tp1Multiple: 1.16,
    tp1SellPercent: 50,
    tp2Multiple: 1.375,
    tp2SellPercent: 30,
    tp3Multiple: 1.75,
    tp3SellPercent: 20,
    moonbagPercent: 0,
    moonbagEnabled: false,
    trailingStopActivationPercent: 15,
    trailingStopDistancePercent: 7,
    failedBreakoutExitPercent: -8,
    postTp1FloorPercent: -3,
    liquidityDeteriorationExitPercent: -6
  },
  STANDARD: {
    stopLossPercent: -20,
    emergencyStopPercent: -30,
    tp1Multiple: 1.2,
    tp1SellPercent: 40,
    tp2Multiple: 1.5,
    tp2SellPercent: 30,
    tp3Multiple: 2,
    tp3SellPercent: 30,
    moonbagPercent: 0,
    moonbagEnabled: false,
    trailingStopActivationPercent: 18,
    trailingStopDistancePercent: 10,
    failedBreakoutExitPercent: -10,
    postTp1FloorPercent: -4,
    liquidityDeteriorationExitPercent: -8
  },
  STRONG_TREND: {
    stopLossPercent: -20,
    emergencyStopPercent: -30,
    tp1Multiple: 1.25,
    tp1SellPercent: 30,
    tp2Multiple: 1.55,
    tp2SellPercent: 35,
    tp3Multiple: 2.1,
    tp3SellPercent: 35,
    moonbagPercent: 0,
    moonbagEnabled: false,
    trailingStopActivationPercent: 25,
    trailingStopDistancePercent: 12,
    failedBreakoutExitPercent: -12,
    postTp1FloorPercent: -5,
    liquidityDeteriorationExitPercent: -8
  }
};

function planHash(templateName: V7ExitTemplateName, values: PlanValues) {
  return createHash("sha256").update(JSON.stringify({
    schemaVersion: V7_EXIT_POLICY_SCHEMA_VERSION,
    templateName,
    ...values
  })).digest("hex");
}

export function selectV7AdaptiveExitPlan(input: {
  pair: NormalizedDexPair;
  intelligence: MarketIntelligence;
  liquidityEvidence: V5LiquidityControlEvidence;
  positionUsd: number;
  roundTripCostPercent: number;
  v5Score: number;
  severeLossProbability?: number | null;
  liquidityCollapseProbability?: number | null;
}): V7AdaptiveExitPlan {
  const marketCap = input.pair.marketCap ?? input.pair.fdv ?? 0;
  const liquidityUsd = input.pair.liquidityUsd ?? 0;
  const pairAgeMinutes = input.pair.pairCreatedAt
    ? Math.max(0, (Date.now() - input.pair.pairCreatedAt.getTime()) / 60_000) : null;
  const rollingMove = input.intelligence.recentPriceChangePercent ?? input.pair.priceChange5m;
  const volatilityProxy = Math.max(
    Math.abs(input.pair.priceChange5m),
    Math.abs(rollingMove),
    Math.abs(input.intelligence.priceAcceleration ?? 0)
  );
  const positionLiquidityBps = liquidityUsd > 0 ? input.positionUsd / liquidityUsd * 10_000 : null;
  const ownershipIncomplete = input.liquidityEvidence.status === "UNKNOWN";
  const defensiveReasons = [
    ownershipIncomplete ? "ownership_or_liquidity_control_incomplete" : null,
    volatilityProxy > 8 ? "higher_short_window_volatility" : null,
    liquidityUsd < 25_000 ? "liquidity_below_preferred_band" : null,
    input.roundTripCostPercent > 5 ? "higher_round_trip_execution_cost" : null,
    pairAgeMinutes !== null && pairAgeMinutes < 30 ? "very_fresh_pair" : null,
    input.v5Score < 65 ? "lower_diagnostic_entry_score" : null,
    (input.severeLossProbability ?? 0) >= 0.35 ? "elevated_severe_loss_probability" : null,
    (input.liquidityCollapseProbability ?? 0) >= 0.2 ? "elevated_liquidity_collapse_probability" : null
  ].filter((value): value is string => Boolean(value));
  const strongTrend = defensiveReasons.length === 0 &&
    input.liquidityEvidence.status === "PASSED" &&
    liquidityUsd >= 25_000 &&
    (input.intelligence.recentLiquidityChangePercent ?? -100) >= 0 &&
    (input.intelligence.recentVolumeRetentionRatio ?? 0) >= 0.8 &&
    (input.intelligence.recentBreakoutObservations ?? 0) >= 3 &&
    (input.intelligence.recentPositiveBuyPressureObservations ?? 0) >= 4 &&
    input.intelligence.buyPressure >= 0.65 &&
    input.intelligence.actualUniqueParticipants5m !== null &&
    input.intelligence.solRegime !== "RISK_OFF" &&
    input.intelligence.memeMarketRegime !== "RISK_OFF" &&
    input.roundTripCostPercent <= 4 &&
    input.v5Score >= 75;
  const templateName: V7ExitTemplateName = defensiveReasons.length
    ? "DEFENSIVE" : strongTrend ? "STRONG_TREND" : "STANDARD";
  const values = V7_EXIT_TEMPLATE_VALUES[templateName];
  return {
    schemaVersion: V7_EXIT_POLICY_SCHEMA_VERSION,
    templateName,
    policyHash: planHash(templateName, values),
    ...values,
    selectionFactors: {
      marketCap, liquidityUsd, pairAgeMinutes, volatilityProxy,
      roundTripCostPercent: input.roundTripCostPercent,
      positionUsd: input.positionUsd, positionLiquidityBps,
      recentLiquidityChangePercent: input.intelligence.recentLiquidityChangePercent ?? null,
      recentVolumeRetentionRatio: input.intelligence.recentVolumeRetentionRatio ?? null,
      breakoutObservations: input.intelligence.recentBreakoutObservations ?? 0,
      positiveBuyPressureObservations: input.intelligence.recentPositiveBuyPressureObservations ?? 0,
      buyPressure: input.intelligence.buyPressure,
      solRegime: input.intelligence.solRegime,
      memeMarketRegime: input.intelligence.memeMarketRegime,
      ownershipCompleteness: input.liquidityEvidence.status,
      severeLossProbability: input.severeLossProbability ?? null,
      liquidityCollapseProbability: input.liquidityCollapseProbability ?? null,
      v5Score: input.v5Score,
      entryScoreRole: "MINOR_MODIFIER"
    },
    selectionReasons: defensiveReasons.length
      ? defensiveReasons
      : strongTrend ? ["fully_measured_persistent_strong_trend"] : ["qualified_standard_breakout"]
  };
}

export function adjustedRemainingSellPercent(input: {
  plannedOriginalPercent: number;
  initialTokenAmount: number;
  remainingTokenAmount: number;
}) {
  const remainingOriginalPercent = input.initialTokenAmount > 0
    ? input.remainingTokenAmount / input.initialTokenAmount * 100 : 0;
  if (remainingOriginalPercent <= 0) return 0;
  return Math.min(100, Math.max(0, input.plannedOriginalPercent / remainingOriginalPercent * 100));
}
