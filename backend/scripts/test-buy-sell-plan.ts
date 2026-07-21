import { getBuyStrategyConfig } from "../src/config/buyStrategyConfig.js";
import { createInitialSellPlan } from "../src/services/buyStrategy/buySellPlanService.js";

const plan = createInitialSellPlan(getBuyStrategyConfig());
console.log(JSON.stringify(plan, null, 2));

if (plan.plannedStopLossPercent >= 0) throw new Error("Stop loss must be negative.");
if (plan.plannedTakeProfit1Percent <= 0 || plan.plannedTakeProfit2Percent <= plan.plannedTakeProfit1Percent) {
  throw new Error("Take-profit ladder is invalid.");
}
if (plan.plannedMoonbagPercent < 0) throw new Error("Moonbag percent cannot be negative.");

console.log("✅ Buy sell-plan fixture is valid");
