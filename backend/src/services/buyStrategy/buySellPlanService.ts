import type { PaperTradingConfig } from "../../config/paperTradingConfig.js";
import type { BuySellPlan } from "./types.js";

export function createInitialSellPlan(config: PaperTradingConfig): BuySellPlan {
  return {
    plannedStopLossPercent: config.stopLossPercent,
    plannedTakeProfit1Percent: (config.tp1Multiple - 1) * 100,
    plannedTakeProfit1SizePercent: config.tp1SellPercent,
    plannedTakeProfit2Percent: (config.tp2Multiple - 1) * 100,
    plannedTakeProfit2SizePercent: config.tp2SellPercent,
    plannedTakeProfit3Percent: (config.tp3Multiple - 1) * 100,
    plannedTakeProfit3SizePercent: config.tp3SellPercent,
    plannedMoonbagPercent: config.moonbagPercent
  };
}

export function createSellPlanFromPersistedExecutionPlan(plan: {
  stopLossPercent: number;
  takeProfit1Multiple: number;
  takeProfit1SellPercent: number;
  takeProfit2Multiple: number;
  takeProfit2SellPercent: number;
  takeProfit3Multiple: number;
  takeProfit3SellPercent: number;
  moonbagPercent: number;
}): BuySellPlan {
  return {
    plannedStopLossPercent: plan.stopLossPercent,
    plannedTakeProfit1Percent: (plan.takeProfit1Multiple - 1) * 100,
    plannedTakeProfit1SizePercent: plan.takeProfit1SellPercent,
    plannedTakeProfit2Percent: (plan.takeProfit2Multiple - 1) * 100,
    plannedTakeProfit2SizePercent: plan.takeProfit2SellPercent,
    plannedTakeProfit3Percent: (plan.takeProfit3Multiple - 1) * 100,
    plannedTakeProfit3SizePercent: plan.takeProfit3SellPercent,
    plannedMoonbagPercent: plan.moonbagPercent
  };
}
