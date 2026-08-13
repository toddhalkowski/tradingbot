import { getBuyStrategyConfig } from "../src/config/buyStrategyConfig.js";
import { getPaperTradingConfig } from "../src/config/paperTradingConfig.js";
import { evaluateHardGates } from "../src/services/buyStrategy/buySignalGateService.js";
import { recommendationForScore, scoreBuySignal } from "../src/services/buyStrategy/buySignalScoringService.js";
import { classifyBuySetup } from "../src/services/buyStrategy/buySetupClassifier.js";
import { createInitialSellPlan } from "../src/services/buyStrategy/buySellPlanService.js";
import { calculateSuggestedPositionUsd } from "../src/services/buyStrategy/positionSizingService.js";
import { fixturePair, fixtureSmartWallet } from "./test-buy-fixtures.js";

const config = getBuyStrategyConfig();
const pair = fixturePair();
const smartWallet = fixtureSmartWallet();
const narrative = { confirmed: true, score: 70, uniqueAuthorCount: 3, displayName: "Test narrative" };
const risk = {
  hasOpenPosition: false,
  openPositionCount: 0,
  buysToday: 0,
  recentSellCooldownActive: false,
  failedSignalCooldownActive: false,
  dailyLossUsd: 0,
  portfolioExposureUsd: 0
};

const gates = evaluateHardGates({ pair, config, smartWallet, narrative, risk });
const setupType = classifyBuySetup(pair, smartWallet, config);
const score = scoreBuySignal(pair, smartWallet, config, undefined, narrative);
const recommendation = recommendationForScore(score.buyScore, !gates.passed);
const size = calculateSuggestedPositionUsd({
  recommendation,
  buyScore: score.buyScore,
  riskLevel: "medium",
  liquidityUsd: pair.liquidityUsd,
  smartWallet,
  config
});
const sellPlan = createInitialSellPlan(getPaperTradingConfig());

console.log(JSON.stringify({ gates, setupType, score, recommendation, size, sellPlan }, null, 2));

if (!gates.passed) throw new Error(`Expected fixture to pass gates: ${gates.reasons.map((item) => item.message).join(", ")}`);
if (setupType === "NONE") throw new Error("Expected fixture to classify as a buy setup.");
if (score.buyScore < 70) throw new Error(`Expected useful buy score, received ${score.buyScore}`);
if (score.narrativeScore <= 0 || score.narrativeScore > 5) throw new Error("X narrative must remain a small supporting score.");
if (size !== null && size > 20) throw new Error("Suggested size exceeded $20.");
if (!sellPlan || sellPlan.plannedTakeProfit1Percent <= 0) throw new Error("Sell plan was not attached.");

const disabledPullback = classifyBuySetup(
  fixturePair({
    priceChange5m: 8,
    priceChange1h: 45,
    priceChange6h: 80,
    liquidityUsd: Math.max(config.preferredLiquidityUsd, 30_000),
    volume1h: Math.max(config.minVolume1hUsd * 2, 10_000),
    buys5m: 24,
    sells5m: 12
  }),
  fixtureSmartWallet({
    buys15m: 0,
    buys30m: 0,
    buys2h: 0,
    sells30m: 0,
    sells2h: 0,
    netFlowUsd: 0,
    averageWalletScore: null,
    highestWalletScore: null,
    confirmationLevel: "none"
  }),
  config
);
if (disabledPullback !== "NONE") throw new Error(`Pullback re-entry must remain disabled, received ${disabledPullback}.`);

console.log("✅ Buy strategy fixture passed scoring, gates, sizing, and sell-plan checks");
