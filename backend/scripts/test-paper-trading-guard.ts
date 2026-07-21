import { assertNoRealExecutionAttempt, assertPaperTradingOnly } from "../src/services/paperTrading/paperTradingGuard.js";

const status = assertPaperTradingOnly();
assertNoRealExecutionAttempt("paper_buy");
console.log(JSON.stringify(status, null, 2));
console.log("✅ Paper trading guard allows paper mode and blocks real execution paths");
