import { getPaperTradingConfig } from "../../config/paperTradingConfig.js";

export const X_CALL_EXECUTION_COST_VERSION = "liquidity-adjusted-round-trip-v1";

function impactBps(notionalUsd: number, liquidityUsd: number | null | undefined) {
  const sideLiquidity = Math.max((liquidityUsd ?? 0) / 2, 1);
  return Math.min(5_000, notionalUsd / (sideLiquidity + notionalUsd) * 10_000);
}

export function estimateCallNetReturn(input: {
  grossReturnPercent: number;
  entryLiquidityUsd: number | null;
  exitLiquidityUsd: number | null;
  positionUsd?: number;
}) {
  const config = getPaperTradingConfig();
  const positionUsd = Math.min(config.maxPositionUsd, Math.max(config.minPositionUsd, input.positionUsd ?? 10));
  const exitGrossUsd = positionUsd * (1 + input.grossReturnPercent / 100);
  const buySlip = Math.min(config.maxExecutionSlippageBps, config.buySlippageBps + impactBps(positionUsd, input.entryLiquidityUsd));
  const sellSlip = Math.min(config.maxExecutionSlippageBps, config.sellSlippageBps + impactBps(Math.max(0, exitGrossUsd), input.exitLiquidityUsd));
  const proportionalFeeRate = (config.tradingFeeBps + config.routingFeeBps) / 10_000;
  const buyFeesUsd = positionUsd * proportionalFeeRate + config.networkFeeUsd;
  const effectiveTokensValueUsd = Math.max(0, positionUsd - buyFeesUsd) / (1 + buySlip / 10_000);
  const sellGrossUsd = effectiveTokensValueUsd * (1 + input.grossReturnPercent / 100) * (1 - sellSlip / 10_000);
  const sellFeesUsd = Math.max(0, sellGrossUsd) * proportionalFeeRate + config.networkFeeUsd;
  const proceedsUsd = Math.max(0, sellGrossUsd - sellFeesUsd);
  const exitImpactBps = impactBps(Math.max(0, exitGrossUsd), input.exitLiquidityUsd);
  const exitLiquiditySufficient = input.exitLiquidityUsd !== null &&
    input.exitLiquidityUsd > 0 &&
    exitImpactBps <= config.maxExecutionSlippageBps &&
    input.exitLiquidityUsd >= Math.max(1_000, exitGrossUsd * 20);
  return {
    netReturnPercent: (proceedsUsd - positionUsd) / positionUsd * 100,
    estimatedRoundTripCostPercent: input.grossReturnPercent - (proceedsUsd - positionUsd) / positionUsd * 100,
    exitLiquiditySufficient,
    exitLiquidityReason: input.exitLiquidityUsd === null || input.exitLiquidityUsd <= 0
      ? "Exit liquidity was unavailable."
      : !exitLiquiditySufficient
        ? `Displayed liquidity or estimated ${exitImpactBps.toFixed(0)} bps price impact was inadequate for a realistic exit.`
        : `Exit liquidity supported the simulated position with approximately ${exitImpactBps.toFixed(0)} bps price impact.`,
    measurementVersion: X_CALL_EXECUTION_COST_VERSION
  };
}
