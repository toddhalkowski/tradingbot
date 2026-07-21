import type { BuyStrategyConfig } from "../../config/buyStrategyConfig.js";
import type { BuySellPlan } from "./types.js";

export function createInitialSellPlan(config: BuyStrategyConfig): BuySellPlan {
  return {
    plannedStopLossPercent: config.defaultStopLossPercent,
    plannedTakeProfit1Percent: (config.takeProfit1Multiple - 1) * 100,
    plannedTakeProfit1SizePercent: config.takeProfit1SellPercent,
    plannedTakeProfit2Percent: (config.takeProfit2Multiple - 1) * 100,
    plannedTakeProfit2SizePercent: config.takeProfit2SellPercent,
    plannedTakeProfit3Percent: (config.takeProfit3Multiple - 1) * 100,
    plannedTakeProfit3SizePercent: config.takeProfit3SellPercent,
    plannedMoonbagPercent: config.moonbagSellPercent
  };
}
