import assert from "node:assert/strict";
import { adjustedRemainingSellPercent, selectV7AdaptiveExitPlan, V7_EXIT_TEMPLATE_VALUES } from "../src/services/paperTrading/v7AdaptiveExitPlanService.js";

const pair = {
  marketCap: 200_000, fdv: 200_000, liquidityUsd: 35_000, priceChange5m: 3,
  pairCreatedAt: new Date(Date.now() - 90 * 60_000)
} as never;
const intelligence = {
  recentPriceChangePercent: 4, priceAcceleration: 1, recentLiquidityChangePercent: 2,
  recentVolumeRetentionRatio: 0.9, recentBreakoutObservations: 4,
  recentPositiveBuyPressureObservations: 4, buyPressure: 0.7,
  actualUniqueParticipants5m: 12, solRegime: "RISK_ON", memeMarketRegime: "RISK_ON"
} as never;
const evidencePassed = { status: "PASSED" } as never;
const strong = selectV7AdaptiveExitPlan({ pair, intelligence, liquidityEvidence: evidencePassed, positionUsd: 20, roundTripCostPercent: 3, v5Score: 80 });
assert.equal(strong.templateName, "STRONG_TREND");
assert.equal(strong.moonbagPercent, 0);
assert.equal(strong.tp1SellPercent + strong.tp2SellPercent + strong.tp3SellPercent, 100);

const defensive = selectV7AdaptiveExitPlan({ pair, intelligence, liquidityEvidence: { status: "UNKNOWN" } as never, positionUsd: 5, roundTripCostPercent: 3, v5Score: 80 });
assert.equal(defensive.templateName, "DEFENSIVE");
for (const values of Object.values(V7_EXIT_TEMPLATE_VALUES)) {
  assert.equal(values.tp1SellPercent + values.tp2SellPercent + values.tp3SellPercent, 100);
  assert.equal(values.moonbagEnabled, false);
  assert.equal(values.moonbagPercent, 0);
}
assert.equal(adjustedRemainingSellPercent({ plannedOriginalPercent: 40, initialTokenAmount: 100, remainingTokenAmount: 100 }), 40);
assert.equal(adjustedRemainingSellPercent({ plannedOriginalPercent: 30, initialTokenAmount: 100, remainingTokenAmount: 60 }), 50);
assert.equal(adjustedRemainingSellPercent({ plannedOriginalPercent: 30, initialTokenAmount: 100, remainingTokenAmount: 30 }), 100);
console.log("V7 adaptive exit plan tests passed.");
