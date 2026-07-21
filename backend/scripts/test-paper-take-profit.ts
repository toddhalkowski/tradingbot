import { evaluatePaperSellDecision } from "../src/services/paperTrading/paperPositionMonitorService.js";
import { paperPairFixture, paperPositionFixture } from "./test-paper-trading-fixtures.js";

const decision = await evaluatePaperSellDecision(paperPositionFixture(), { ...paperPairFixture, priceUsd: 0.00002 });
if (!decision.shouldSell || decision.sellReason !== "TAKE_PROFIT_1") {
  throw new Error(`Expected TAKE_PROFIT_1, got ${decision.sellReason}`);
}
console.log(JSON.stringify(decision, null, 2));
console.log("✅ Paper take-profit decision sells the first ladder level at 2x");
