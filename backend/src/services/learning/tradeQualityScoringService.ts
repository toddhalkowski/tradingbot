import type { TradeOutcomeAnalysis } from "./types.js";

function clamp(value: number, min = 0, max = 100) {
  return Math.min(max, Math.max(min, Math.round(value)));
}

export const tradeQualityScoringService = {
  score(input: Omit<TradeOutcomeAnalysis, "tradeQualityScore">) {
    const profitScore =
      input.finalReturnPercent >= 400 ? 30 :
        input.finalReturnPercent >= 200 ? 27 :
          input.finalReturnPercent >= 100 ? 24 :
            input.finalReturnPercent >= 25 ? 18 :
              input.finalReturnPercent >= 0 ? 12 : 4;

    const riskScore =
      input.maxDrawdownPercent >= -10 ? 20 :
        input.maxDrawdownPercent >= -20 ? 16 :
          input.maxDrawdownPercent >= -30 ? 10 : 3;

    const entryScore =
      input.timeTo2xMinutes !== null && input.timeTo2xMinutes <= 120 ? 20 :
        input.maxGainPercent >= 50 ? 14 :
          input.maxGainPercent > 0 ? 8 : 2;

    const exitScore =
      input.wasExitGood ? 20 :
        input.didHit2x && input.finalReturnPercent > 25 ? 15 :
          input.wasExitTooEarly || input.wasExitTooLate ? 7 : 10;

    const signalScore =
      input.wasSmartWalletConfirmationUseful && input.wasMomentumUseful ? 10 :
        input.wasSmartWalletConfirmationUseful || input.wasMomentumUseful ? 7 : 3;

    const penalties =
      (input.didStopOut ? 14 : 0) +
      (input.didEmergencyExit ? 20 : 0) +
      (input.didLiquidityCollapse ? 16 : 0) +
      (input.wasEntryOverextended ? 8 : 0) +
      (input.wasLiquidityTooLow ? 10 : 0) +
      (input.didVolumeDie ? 8 : 0);

    return clamp(profitScore + riskScore + entryScore + exitScore + signalScore - penalties);
  }
};
