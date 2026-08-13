import { getPaperTradingConfig } from "../src/config/paperTradingConfig.js";
import {
  createInitialSellPlan,
  createSellPlanFromPersistedExecutionPlan
} from "../src/services/buyStrategy/buySellPlanService.js";

const config = getPaperTradingConfig();
const plan = createInitialSellPlan(config);
console.log(JSON.stringify(plan, null, 2));

if (plan.plannedStopLossPercent >= 0) throw new Error("Stop loss must be negative.");
if (plan.plannedTakeProfit1Percent <= 0 || plan.plannedTakeProfit2Percent <= plan.plannedTakeProfit1Percent) {
  throw new Error("Take-profit ladder is invalid.");
}
if (plan.plannedMoonbagPercent < 0) throw new Error("Moonbag percent cannot be negative.");
if (plan.plannedStopLossPercent !== config.stopLossPercent) throw new Error("Displayed stop does not match paper execution.");
if (plan.plannedTakeProfit1Percent !== (config.tp1Multiple - 1) * 100) throw new Error("Displayed TP1 does not match paper execution.");
if (plan.plannedTakeProfit1SizePercent !== config.tp1SellPercent) throw new Error("Displayed TP1 size does not match paper execution.");

const persistedPlan = createSellPlanFromPersistedExecutionPlan({
  stopLossPercent: config.stopLossPercent,
  takeProfit1Multiple: config.tp1Multiple,
  takeProfit1SellPercent: config.tp1SellPercent,
  takeProfit2Multiple: config.tp2Multiple,
  takeProfit2SellPercent: config.tp2SellPercent,
  takeProfit3Multiple: config.tp3Multiple,
  takeProfit3SellPercent: config.tp3SellPercent,
  moonbagPercent: config.moonbagPercent
});
if (JSON.stringify(persistedPlan) !== JSON.stringify(plan)) {
  throw new Error("Persisted execution plan does not reproduce the displayed sell plan.");
}

console.log("✅ Buy sell-plan fixture is valid");
