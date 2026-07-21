import { labelOutcome } from "../src/services/learning/tradeOutcomeLabelingService.js";

const winner = labelOutcome({ finalReturnPercent: 110, maxGainPercent: 130, exitReason: "TAKE_PROFIT_1", didStopOut: false, didEmergencyExit: false, didLiquidityCollapse: false, holdTimeMinutes: 40 });
const stop = labelOutcome({ finalReturnPercent: -30, maxGainPercent: 4, exitReason: "STOP_LOSS", didStopOut: true, didEmergencyExit: false, didLiquidityCollapse: false, holdTimeMinutes: 10 });
const emergency = labelOutcome({ finalReturnPercent: -50, maxGainPercent: 0, exitReason: "EMERGENCY_EXIT", didStopOut: false, didEmergencyExit: true, didLiquidityCollapse: false, holdTimeMinutes: 8 });
const falsePositive = labelOutcome({ finalReturnPercent: -25, maxGainPercent: 5, exitReason: "TIME_EXIT", didStopOut: false, didEmergencyExit: false, didLiquidityCollapse: false, holdTimeMinutes: 90 });

if (winner !== "WINNER_2X") throw new Error(`Expected WINNER_2X, got ${winner}.`);
if (stop !== "STOP_LOSS") throw new Error(`Expected STOP_LOSS, got ${stop}.`);
if (emergency !== "EMERGENCY_EXIT") throw new Error(`Expected EMERGENCY_EXIT, got ${emergency}.`);
if (falsePositive !== "FALSE_POSITIVE") throw new Error(`Expected FALSE_POSITIVE, got ${falsePositive}.`);

console.log("Trade outcome labeling OK.");
