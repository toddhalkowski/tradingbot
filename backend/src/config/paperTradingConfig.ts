import { env } from "./env.js";

export type PaperTradingConfig = {
  enabled: boolean;
  autoBuyEnabled: boolean;
  autoSellEnabled: boolean;
  telegramEnabled: boolean;
  buyStrongWatchEnabled: boolean;
  minBuyScore: number;
  requireSmartWalletConfirmation: boolean;
  realTradingEnabled: boolean;
  realAutoBuyEnabled: boolean;
  realAutoSellEnabled: boolean;
  requireRealTradingConfirmation: boolean;
  startingBalanceUsd: number;
  basePositionUsd: number;
  maxPositionUsd: number;
  minPositionUsd: number;
  maxOpenPositions: number;
  maxDailyBuys: number;
  maxDailyLossUsd: number;
  maxTotalExposureUsd: number;
  buySlippageBps: number;
  sellSlippageBps: number;
  tradingFeeBps: number;
  networkFeeUsd: number;
  routingFeeBps: number;
  maxExecutionSlippageBps: number;
  maxMarketDataAgeSeconds: number;
  minLiquidityUsd: number;
  monitorIntervalSeconds: number;
  metricsIntervalMinutes: number;
  readinessCompletedTrades: number;
  tp1Multiple: number;
  tp1SellPercent: number;
  tp2Multiple: number;
  tp2SellPercent: number;
  tp3Multiple: number;
  tp3SellPercent: number;
  moonbagPercent: number;
  moonbagEnabled: boolean;
  stopLossPercent: number;
  emergencyStopPercent: number;
  trailingStopActivationPercent: number;
  trailingStopDistancePercent: number;
  maxHoldMinutes: number;
  smartWalletExitEnabled: boolean;
  liquidityExitEnabled: boolean;
  volumeExitEnabled: boolean;
  timeExitEnabled: boolean;
};

function positive(value: number, fallback: number) {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

export function getPaperTradingConfig(): PaperTradingConfig {
  const maxPositionUsd = Math.min(positive(env.paperMaxPositionUsd, 20), 20);
  const minPositionUsd = Math.min(positive(env.paperMinPositionUsd, 5), maxPositionUsd);
  const basePositionUsd = Math.min(Math.max(positive(env.paperBasePositionUsd, 10), minPositionUsd), maxPositionUsd);

  return {
    enabled: env.enablePaperTrading,
    autoBuyEnabled: env.enablePaperAutoBuy,
    autoSellEnabled: env.enablePaperAutoSell,
    telegramEnabled: env.enablePaperTradeTelegram,
    buyStrongWatchEnabled: env.paperBuyStrongWatchEnabled,
    minBuyScore: Math.max(60, Math.min(90, Math.floor(env.paperMinBuyScore))),
    requireSmartWalletConfirmation: env.paperRequireSmartWalletConfirmation,
    realTradingEnabled: env.enableRealTrading,
    realAutoBuyEnabled: env.enableRealAutoBuy,
    realAutoSellEnabled: env.enableRealAutoSell,
    requireRealTradingConfirmation: env.requireRealTradingConfirmation,
    startingBalanceUsd: positive(env.paperStartingBalanceUsd, 250),
    basePositionUsd,
    maxPositionUsd,
    minPositionUsd,
    maxOpenPositions: Math.max(1, Math.floor(positive(env.paperMaxOpenPositions, 5))),
    maxDailyBuys: Number.isFinite(env.paperMaxDailyBuys) ? Math.max(0, Math.floor(env.paperMaxDailyBuys)) : 5,
    // Zero deliberately disables the paper-only daily loss circuit breaker so
    // longer research samples can continue collecting trades. Negative/invalid
    // values retain the safe default.
    maxDailyLossUsd: Number.isFinite(env.paperMaxDailyLossUsd) && env.paperMaxDailyLossUsd >= 0
      ? env.paperMaxDailyLossUsd
      : 30,
    maxTotalExposureUsd: positive(env.paperMaxTotalExposureUsd, 100),
    buySlippageBps: Math.max(0, env.paperBuySlippageBps),
    sellSlippageBps: Math.max(0, env.paperSellSlippageBps),
    tradingFeeBps: Math.max(0, env.paperTradingFeeBps),
    networkFeeUsd: 0.01,
    routingFeeBps: 10,
    maxExecutionSlippageBps: 2_000,
    maxMarketDataAgeSeconds: positive(env.paperMaxMarketDataAgeSeconds, 30),
    minLiquidityUsd: positive(env.paperMinLiquidityUsd, 10_000),
    monitorIntervalSeconds: Math.max(5, Math.floor(positive(env.paperPositionMonitorIntervalSeconds, 15))),
    metricsIntervalMinutes: Math.max(1, Math.floor(positive(env.paperMetricsIntervalMinutes, 5))),
    readinessCompletedTrades: Math.max(100, Math.floor(positive(env.paperReadinessCompletedTrades, 100))),
    tp1Multiple: positive(env.paperTp1Multiple, 2),
    tp1SellPercent: Math.min(Math.max(positive(env.paperTp1SellPercent, 40), 1), 100),
    tp2Multiple: positive(env.paperTp2Multiple, 3),
    tp2SellPercent: Math.min(Math.max(positive(env.paperTp2SellPercent, 30), 1), 100),
    tp3Multiple: positive(env.paperTp3Multiple, 5),
    tp3SellPercent: Math.min(Math.max(positive(env.paperTp3SellPercent, 20), 1), 100),
    moonbagPercent: Math.min(Math.max(env.paperMoonbagPercent, 0), 100),
    moonbagEnabled: env.paperMoonbagEnabled,
    stopLossPercent: Math.min(env.paperStopLossPercent, -1),
    emergencyStopPercent: Math.min(env.paperEmergencyStopPercent, -1),
    trailingStopActivationPercent: positive(env.paperTrailingStopActivationPercent, 100),
    trailingStopDistancePercent: positive(env.paperTrailingStopDistancePercent, 35),
    maxHoldMinutes: Math.max(30, Math.floor(positive(env.paperMaxHoldMinutes, 1440))),
    smartWalletExitEnabled: env.paperSmartWalletExitEnabled,
    liquidityExitEnabled: env.paperLiquidityExitEnabled,
    volumeExitEnabled: env.paperVolumeExitEnabled,
    timeExitEnabled: env.paperTimeExitEnabled
  };
}
