import { unrealizedPnl } from "../src/services/paperTrading/paperPnlService.js";
import { classifyV5AdaptiveExit } from "../src/services/paperTrading/paperPositionMonitorService.js";
import { resolvePaperSellNotificationSummary } from "../src/services/paperTrading/paperSellExecutionService.js";

const pnl = unrealizedPnl({ remainingTokenAmount: 990_000, currentPriceUsd: 0.000013, averageEntryPriceUsd: 0.00001 });
if (pnl.pnlUsd <= 0 || pnl.pnlPercent <= 0) throw new Error("Expected positive paper unrealized P/L.");
if (classifyV5AdaptiveExit({ liquidityDropPct: 92, currentLiquidityUsd: 1_000, initialPositionSizeUsd: 5 }) !== "LIQUIDITY_COLLAPSE") {
  throw new Error("Expected a V5 adaptive exit during a liquidity collapse to be classified as LIQUIDITY_COLLAPSE.");
}
const liquidationRetry = resolvePaperSellNotificationSummary({
  requestedSellPercent: 100, fillRatio: 0.64, isClosed: false,
  priorRealizedPnlUsd: -2.91, fillRealizedPnlUsd: -1.05,
  fillRealizedPnlPercent: -92.2, initialPositionSizeUsd: 5
});
if (liquidationRetry.shouldNotify) throw new Error("A partial emergency-liquidation retry must not send a separate alert.");
const completedLiquidation = resolvePaperSellNotificationSummary({
  requestedSellPercent: 100, fillRatio: 1, isClosed: true,
  priorRealizedPnlUsd: -4.68, fillRealizedPnlUsd: -0.01,
  fillRealizedPnlPercent: -46711, initialPositionSizeUsd: 5
});
if (!completedLiquidation.shouldNotify || Math.abs(completedLiquidation.realizedPnlUsd + 4.69) > 0.001 ||
  Math.abs(completedLiquidation.realizedPnlPercent + 93.8) > 0.01) {
  throw new Error("The final liquidation alert must show cumulative position P/L rather than dust-fill P/L.");
}
console.log(JSON.stringify(pnl, null, 2));
console.log("✅ Paper position monitor P/L math is valid for fresh market snapshots");
