import type { PaperTradingConfig } from "../../config/paperTradingConfig.js";
import { paperSellPlanRepository } from "../../db/repositories/paperSellPlanRepository.js";
import type { V7AdaptiveExitPlan } from "./v7AdaptiveExitPlanService.js";

const learnedSellKeys = new Set<keyof PaperTradingConfig>([
  "trailingStopActivationPercent",
  "trailingStopDistancePercent"
]);

export function applyApprovedSellConfig(
  environmentConfig: PaperTradingConfig,
  strategyVersion?: { source?: string; status?: string; configJson?: Record<string, unknown> } | null
) {
  if (!strategyVersion || strategyVersion.status !== "ACTIVE" || !strategyVersion.source?.startsWith("learning")) {
    return environmentConfig;
  }
  const learned = strategyVersion.configJson?.paperTrading;
  if (!learned || typeof learned !== "object") return environmentConfig;
  const merged = { ...environmentConfig };
  for (const key of learnedSellKeys) {
    const value = (learned as Record<string, unknown>)[key];
    if (typeof value === "number" && Number.isFinite(value) && value > 0) {
      (merged as unknown as Record<string, unknown>)[key] = value;
    }
  }
  return merged;
}

export const paperSellPlanService = {
  create(
    positionId: string,
    config: PaperTradingConfig,
    strategyVersion?: { source?: string; status?: string; configJson?: Record<string, unknown> } | null,
    adaptivePlan?: V7AdaptiveExitPlan
  ) {
    return paperSellPlanRepository.createForPosition(positionId, applyApprovedSellConfig(config, strategyVersion), adaptivePlan);
  },
  get(positionId: string) {
    return paperSellPlanRepository.findForPosition(positionId);
  },
  markTakeProfitHit(positionId: string, level: 1 | 2 | 3) {
    return paperSellPlanRepository.markTakeProfitHit(positionId, level);
  }
};
