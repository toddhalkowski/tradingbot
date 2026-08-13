import { calculateLiquidityCollapseFeatures } from "../src/services/learning/v5LiquidityCollapseResearchService.js";

const openedAt = new Date("2026-08-09T00:00:00Z");
const result = calculateLiquidityCollapseFeatures({
  openedAt,
  entryLiquidityUsd: 100,
  points: [
    { observedAt: openedAt, liquidityUsd: 100 },
    { observedAt: new Date(openedAt.getTime() + 60_000), liquidityUsd: 90 },
    { observedAt: new Date(openedAt.getTime() + 120_000), liquidityUsd: 50 }
  ]
});

if (result.finalLiquidityChangePercent !== -50) throw new Error("Final liquidity change was incorrect.");
if (Math.round(result.maximumSingleDropPercent ?? 0) !== -44) throw new Error("Single-step liquidity drop was incorrect.");
if (result.maximumTwoMinuteDropPercent !== -50) throw new Error("Two-minute liquidity drop was incorrect.");
if (result.secondsTo10PctDrop !== 60 || result.secondsTo25PctDrop !== 120 || result.secondsTo50PctDrop !== 120) {
  throw new Error("Liquidity-drop timing was incorrect.");
}
if (result.timelinePointCount !== 3) throw new Error("Timeline point count was incorrect.");
console.log("✅ V5 liquidity-collapse research measures drop speed and severity without strategy influence");
