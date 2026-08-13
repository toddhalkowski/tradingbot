import { calculateWindowMetric, strategyPerformanceService } from "../src/services/learning/strategyPerformanceService.js";

const outcomes = [
  {
    paperPositionId: "z-old",
    createdAt: "2026-01-01T00:00:00.000Z",
    buySignalId: null,
    strategyConfigVersionId: null,
    tokenAddress: "a",
    pairAddress: "pa",
    outcomeLabel: "WINNER_2X",
    finalReturnPercent: 120,
    finalReturnMultiple: 2.2,
    realizedPnlUsd: 12,
    maxGainPercent: 140,
    maxGainMultiple: 2.4,
    maxDrawdownPercent: -10,
    timeToMaxGainMinutes: 20,
    timeTo2xMinutes: 15,
    timeTo3xMinutes: null,
    timeTo5xMinutes: null,
    holdTimeMinutes: 60,
    exitReason: "TAKE_PROFIT_1",
    didHit2x: true,
    didHit3x: false,
    didHit5x: false,
    didStopOut: false,
    didEmergencyExit: false,
    didSmartWalletDumpBeforeExit: false,
    didLiquidityCollapse: false,
    didVolumeDie: false,
    wasEntryOverextended: false,
    wasLiquidityTooLow: false,
    wasSmartWalletConfirmationUseful: true,
    wasMomentumUseful: true,
    wasExitGood: true,
    wasExitTooEarly: false,
    wasExitTooLate: false,
    tradeQualityScore: 90
  },
  {
    paperPositionId: "a-new",
    createdAt: "2026-01-02T00:00:00.000Z",
    buySignalId: null,
    strategyConfigVersionId: null,
    tokenAddress: "b",
    pairAddress: "pb",
    outcomeLabel: "STOP_LOSS",
    finalReturnPercent: -30,
    finalReturnMultiple: 0.7,
    realizedPnlUsd: -3,
    maxGainPercent: 8,
    maxGainMultiple: 1.08,
    maxDrawdownPercent: -30,
    timeToMaxGainMinutes: null,
    timeTo2xMinutes: null,
    timeTo3xMinutes: null,
    timeTo5xMinutes: null,
    holdTimeMinutes: 20,
    exitReason: "STOP_LOSS",
    didHit2x: false,
    didHit3x: false,
    didHit5x: false,
    didStopOut: true,
    didEmergencyExit: false,
    didSmartWalletDumpBeforeExit: false,
    didLiquidityCollapse: false,
    didVolumeDie: true,
    wasEntryOverextended: true,
    wasLiquidityTooLow: true,
    wasSmartWalletConfirmationUseful: false,
    wasMomentumUseful: false,
    wasExitGood: false,
    wasExitTooEarly: false,
    wasExitTooLate: false,
    tradeQualityScore: 10
  }
];

const metric = calculateWindowMetric("test", outcomes);

if (metric.tradeCount !== 2) throw new Error("Expected two trades in metric.");
if (metric.winRate !== 50) throw new Error(`Expected 50% win rate, got ${metric.winRate}.`);
if (metric.hit2xRate !== 50) throw new Error(`Expected 50% 2x hit rate, got ${metric.hit2xRate}.`);
const lastOne = strategyPerformanceService.calculateWindows(outcomes, [1]).find((row) => row.windowName === "last_1");
if (!lastOne || lastOne.averageReturnPercent !== -30) {
  throw new Error("Expected chronological windowing to use createdAt rather than UUID order.");
}

console.log("Feature/performance metric calculations OK.");
