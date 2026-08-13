import { evaluatePaperSellDecision } from "../src/services/paperTrading/paperPositionMonitorService.js";
import { paperPairFixture, paperPositionFixture } from "./test-paper-trading-fixtures.js";

const decision = await evaluatePaperSellDecision(paperPositionFixture(), { ...paperPairFixture, priceUsd: 0.0000069 });
if (!decision.shouldSell || decision.sellReason !== "STOP_LOSS") {
  throw new Error(`Expected STOP_LOSS, got ${decision.sellReason}`);
}

const deteriorationDecision = await evaluatePaperSellDecision(paperPositionFixture(), {
  ...paperPairFixture,
  priceUsd: 0.000009,
  priceChange5m: -5,
  buys5m: 10,
  sells5m: 15,
  liquidityUsd: 44_000,
  volume1h: 18_000
});
if (!deteriorationDecision.shouldSell || deteriorationDecision.sellReason !== "SOFT_DETERIORATION") {
  throw new Error(`Expected SOFT_DETERIORATION, got ${deteriorationDecision.sellReason}`);
}
console.log(JSON.stringify(decision, null, 2));
console.log(JSON.stringify(deteriorationDecision, null, 2));
console.log("✅ Paper stop-loss and earlier deterioration exits trigger at their configured thresholds");
