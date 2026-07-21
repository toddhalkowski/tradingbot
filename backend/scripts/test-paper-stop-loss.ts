import { evaluatePaperSellDecision } from "../src/services/paperTrading/paperPositionMonitorService.js";
import { paperPairFixture, paperPositionFixture } from "./test-paper-trading-fixtures.js";

const decision = await evaluatePaperSellDecision(paperPositionFixture(), { ...paperPairFixture, priceUsd: 0.0000069 });
if (!decision.shouldSell || decision.sellReason !== "STOP_LOSS") {
  throw new Error(`Expected STOP_LOSS, got ${decision.sellReason}`);
}
console.log(JSON.stringify(decision, null, 2));
console.log("✅ Paper stop-loss decision closes the position at the configured loss threshold");
