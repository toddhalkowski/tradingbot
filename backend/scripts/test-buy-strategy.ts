import { getBuyStrategyConfig } from "../src/config/buyStrategyConfig.js";
import { evaluateHardGates } from "../src/services/buyStrategy/buySignalGateService.js";
import { recommendationForScore, scoreBuySignal } from "../src/services/buyStrategy/buySignalScoringService.js";
import { classifyBuySetup } from "../src/services/buyStrategy/buySetupClassifier.js";
import { createInitialSellPlan } from "../src/services/buyStrategy/buySellPlanService.js";
import { calculateSuggestedPositionUsd } from "../src/services/buyStrategy/positionSizingService.js";
import { fixturePair, fixtureSmartWallet } from "./test-buy-fixtures.js";

const config = getBuyStrategyConfig();
const pair = fixturePair();
const smartWallet = fixtureSmartWallet();
const risk = {
  hasOpenPosition: false,
  openPositionCount: 0,
  buysToday: 0,
  recentSellCooldownActive: false,
  failedSignalCooldownActive: false,
  dailyLossUsd: 0,
  portfolioExposureUsd: 0
};

const gates = evaluateHardGates({ pair, config, smartWallet, risk });
const setupType = classifyBuySetup(pair, smartWallet, config);
const score = scoreBuySignal(pair, smartWallet, config);
const recommendation = recommendationForScore(score.buyScore, !gates.passed);
const size = calculateSuggestedPositionUsd({
  recommendation,
  buyScore: score.buyScore,
  riskLevel: "medium",
  liquidityUsd: pair.liquidityUsd,
  smartWallet,
  config
});
const sellPlan = createInitialSellPlan(config);

console.log(JSON.stringify({ gates, setupType, score, recommendation, size, sellPlan }, null, 2));

if (!gates.passed) throw new Error(`Expected fixture to pass gates: ${gates.reasons.map((item) => item.message).join(", ")}`);
if (setupType === "NONE") throw new Error("Expected fixture to classify as a buy setup.");
if (score.buyScore < 70) throw new Error(`Expected useful buy score, received ${score.buyScore}`);
if (size !== null && size > 20) throw new Error("Suggested size exceeded $20.");
if (!sellPlan || sellPlan.plannedTakeProfit1Percent <= 0) throw new Error("Sell plan was not attached.");

console.log("✅ Buy strategy fixture passed scoring, gates, sizing, and sell-plan checks");
