import { getPaperTradingConfig } from "../src/config/paperTradingConfig.js";
import { simulatePaperSellFill } from "../src/services/paperTrading/paperFillSimulator.js";
import { cumulativeRealizedReturnPercent, realizedSellPnl } from "../src/services/paperTrading/paperPnlService.js";
import { paperPairFixture } from "./test-paper-trading-fixtures.js";

const pair = { ...paperPairFixture, priceUsd: 0.00002 };
const fill = simulatePaperSellFill(pair, 400_000, getPaperTradingConfig());
const pnl = realizedSellPnl({ soldTokenAmount: 400_000, fillPriceUsd: fill.fillPriceUsd, averageEntryPriceUsd: 0.00001, feeUsd: fill.feeUsd });
if (fill.fillPriceUsd >= pair.priceUsd) throw new Error("Sell fill should include negative slippage.");
if (pnl.pnlUsd <= 0) throw new Error("2x sell fixture should produce positive realized paper P/L.");
const cumulativeReturn = cumulativeRealizedReturnPercent({
  priorRealizedPnlUsd: 4,
  newRealizedPnlUsd: -1,
  initialPositionSizeUsd: 10
});
if (cumulativeReturn !== 30) {
  throw new Error(`Expected cumulative position return of 30%, got ${cumulativeReturn}%.`);
}
console.log(JSON.stringify({ fill, pnl }, null, 2));
console.log("✅ Paper sell fill and cumulative partial-exit return calculations are valid");
