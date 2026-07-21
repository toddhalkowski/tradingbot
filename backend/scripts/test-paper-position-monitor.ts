import { unrealizedPnl } from "../src/services/paperTrading/paperPnlService.js";

const pnl = unrealizedPnl({ remainingTokenAmount: 990_000, currentPriceUsd: 0.000013, averageEntryPriceUsd: 0.00001 });
if (pnl.pnlUsd <= 0 || pnl.pnlPercent <= 0) throw new Error("Expected positive paper unrealized P/L.");
console.log(JSON.stringify(pnl, null, 2));
console.log("✅ Paper position monitor P/L math is valid for fresh market snapshots");
