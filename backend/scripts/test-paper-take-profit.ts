import { evaluatePaperSellDecision, evaluatePostTp1Protection } from "../src/services/paperTrading/paperPositionMonitorService.js";
import { paperPairFixture, paperPositionFixture } from "./test-paper-trading-fixtures.js";

const decision = await evaluatePaperSellDecision(paperPositionFixture(), { ...paperPairFixture, priceUsd: 0.00002 });
if (!decision.shouldSell || decision.sellReason !== "TAKE_PROFIT_1") {
  throw new Error(`Expected TAKE_PROFIT_1, got ${decision.sellReason}`);
}
const protectedTrail = evaluatePostTp1Protection({
  tp1Hit: true,
  currentReturnPct: 32,
  maxGainPercent: 45,
  tp1TriggerPercent: 25
});
if (protectedTrail?.sellReason !== "POST_TP1_TRAILING_STOP") {
  throw new Error(`Expected post-TP1 trailing protection, got ${protectedTrail?.sellReason ?? "HOLD"}`);
}
const protectedFloor = evaluatePostTp1Protection({
  tp1Hit: true,
  currentReturnPct: -4.5,
  maxGainPercent: 30,
  tp1TriggerPercent: 25
});
if (protectedFloor?.sellReason !== "POST_TP1_BREAKEVEN_PROTECTION") {
  throw new Error(`Expected post-TP1 breakeven protection, got ${protectedFloor?.sellReason ?? "HOLD"}`);
}
console.log(JSON.stringify(decision, null, 2));
console.log("✅ Paper take-profit and post-TP1 protection decisions are valid");
