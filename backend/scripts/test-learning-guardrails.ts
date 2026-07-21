import { strategyPromotionGuard } from "../src/services/learning/strategyPromotionGuard.js";

const unsafeRealTrading = strategyPromotionGuard.validateSuggestion({
  parameterName: "ENABLE_REAL_TRADING",
  currentValue: false,
  suggestedValue: true,
  sampleSize: 100,
  confidenceScore: 95
});

const unsafePosition = strategyPromotionGuard.validateSuggestion({
  parameterName: "MAX_POSITION_USD",
  currentValue: 20,
  suggestedValue: 25,
  sampleSize: 100,
  confidenceScore: 95
});

const unsafeStop = strategyPromotionGuard.validateSuggestion({
  parameterName: "DEFAULT_STOP_LOSS_PERCENT",
  currentValue: -30,
  suggestedValue: 0,
  sampleSize: 100,
  confidenceScore: 95
});

const safeLiquidity = strategyPromotionGuard.validateSuggestion({
  parameterName: "MIN_LIQUIDITY_USD",
  currentValue: 10000,
  suggestedValue: 12500,
  sampleSize: 50,
  confidenceScore: 80
});

if (unsafeRealTrading.allowed) throw new Error("Guardrail allowed real trading.");
if (unsafePosition.allowed) throw new Error("Guardrail allowed position size above $20.");
if (unsafeStop.allowed) throw new Error("Guardrail allowed stop loss removal.");
if (!safeLiquidity.allowed) throw new Error(`Guardrail rejected safe liquidity change: ${safeLiquidity.failures.join(" ")}`);

console.log("Learning guardrails OK.");
