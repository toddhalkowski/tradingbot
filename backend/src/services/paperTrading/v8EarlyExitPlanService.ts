import { createHash } from "node:crypto";
import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";
import type { MarketIntelligence } from "../buyStrategy/marketIntelligenceService.js";
import type { V7AdaptiveExitPlan } from "./v7AdaptiveExitPlanService.js";

export const V8_EXIT_POLICY_SCHEMA_VERSION = "v8-optimized-asymmetric-exits-v4";
export type V8ExitTemplateName = "DEFENSIVE" | "STANDARD" | "STRONG_TREND";

type Values = Pick<V7AdaptiveExitPlan,
  "stopLossPercent" | "emergencyStopPercent" |
  "tp1Multiple" | "tp1SellPercent" | "tp2Multiple" | "tp2SellPercent" |
  "tp3Multiple" | "tp3SellPercent" | "moonbagPercent" | "moonbagEnabled" |
  "trailingStopActivationPercent" | "trailingStopDistancePercent" |
  "failedBreakoutExitPercent" | "postTp1FloorPercent" |
  "liquidityDeteriorationExitPercent">;

export const V8_EXIT_TEMPLATE_VALUES: Record<V8ExitTemplateName, Values> = {
  DEFENSIVE: {
    stopLossPercent: -10, emergencyStopPercent: -20,
    tp1Multiple: 1.18, tp1SellPercent: 50,
    tp2Multiple: 1.40, tp2SellPercent: 30,
    tp3Multiple: 1.70, tp3SellPercent: 20,
    moonbagPercent: 0, moonbagEnabled: false,
    trailingStopActivationPercent: 18, trailingStopDistancePercent: 5,
    failedBreakoutExitPercent: -6, postTp1FloorPercent: -1,
    liquidityDeteriorationExitPercent: -7
  },
  STANDARD: {
    stopLossPercent: -12, emergencyStopPercent: -20,
    tp1Multiple: 1.25, tp1SellPercent: 40,
    tp2Multiple: 1.50, tp2SellPercent: 30,
    tp3Multiple: 1.70, tp3SellPercent: 30,
    moonbagPercent: 0, moonbagEnabled: false,
    trailingStopActivationPercent: 25, trailingStopDistancePercent: 7,
    failedBreakoutExitPercent: -7, postTp1FloorPercent: 0,
    liquidityDeteriorationExitPercent: -8
  },
  STRONG_TREND: {
    stopLossPercent: -14, emergencyStopPercent: -22,
    tp1Multiple: 1.30, tp1SellPercent: 30,
    tp2Multiple: 1.75, tp2SellPercent: 30,
    tp3Multiple: 3.00, tp3SellPercent: 40,
    moonbagPercent: 0, moonbagEnabled: false,
    trailingStopActivationPercent: 30, trailingStopDistancePercent: 9,
    failedBreakoutExitPercent: -8, postTp1FloorPercent: 0,
    liquidityDeteriorationExitPercent: -8
  }
};

export function selectV8EarlyExitPlan(input: {
  pair: NormalizedDexPair;
  intelligence: MarketIntelligence;
  ownershipStatus: "PASSED" | "UNKNOWN" | "CONFIRMED_FAILURE";
  positionUsd: number;
  roundTripCostPercent: number;
  launchStage: string;
}): V7AdaptiveExitPlan {
  const liquidity = input.pair.liquidityUsd ?? 0;
  const unknown = input.ownershipStatus === "UNKNOWN";
  const defensiveReasons = [
    unknown && (liquidity < 18_000 || input.roundTripCostPercent > 6)
      ? "on_chain_evidence_incomplete_with_execution_uncertainty" : null,
    liquidity < 10_000 ? "thin_low_cap_liquidity" : null,
    Math.abs(input.pair.priceChange5m) >= 12 ? "high_short_window_volatility" : null,
    input.roundTripCostPercent > 6 ? "higher_execution_cost" : null,
    input.launchStage === "BONDING_CURVE_EXPANSION" ? "pre_graduation_execution_uncertainty" : null
  ].filter((value): value is string => Boolean(value));
  const strong = defensiveReasons.length === 0 &&
    input.intelligence.buyPressure >= 0.65 &&
    (input.intelligence.recentPositiveBuyPressureObservations ?? 0) >= 3 &&
    (input.intelligence.recentVolumeRetentionRatio ?? 0) >= 0.85 &&
    (input.intelligence.recentLiquidityChangePercent ?? -1) >= 0 &&
    input.intelligence.priceAcceleration !== null && input.intelligence.priceAcceleration >= 0;
  const templateName: V8ExitTemplateName = defensiveReasons.length ? "DEFENSIVE" : strong ? "STRONG_TREND" : "STANDARD";
  const values = V8_EXIT_TEMPLATE_VALUES[templateName];
  const policyHash = createHash("sha256").update(JSON.stringify({
    schemaVersion: V8_EXIT_POLICY_SCHEMA_VERSION, templateName, ...values
  })).digest("hex");
  return {
    ...values,
    schemaVersion: V8_EXIT_POLICY_SCHEMA_VERSION as never,
    templateName,
    policyHash,
    selectionFactors: {
      launchStage: input.launchStage, liquidityUsd: liquidity,
      priceChange5m: input.pair.priceChange5m,
      buyPressure: input.intelligence.buyPressure,
      liquidityChangePercent: input.intelligence.recentLiquidityChangePercent ?? null,
      participantEvidenceAvailable: input.intelligence.actualUniqueParticipants5m !== null,
      ownershipStatus: input.ownershipStatus,
      positionUsd: input.positionUsd,
      roundTripCostPercent: input.roundTripCostPercent
    },
    selectionReasons: defensiveReasons.length ? defensiveReasons : strong
      ? ["broad_persistent_early_trend"] : ["qualified_early_meme_setup"]
  };
}
