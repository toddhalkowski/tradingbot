import { env } from "./env.js";

export type BuyStrategyConfig = {
  enabled: boolean;
  telegramEnabled: boolean;
  realAutoBuyEnabled: boolean;
  paperBuyEnabled: boolean;
  paperAllowMarketQualityWithoutConfirmation: boolean;
  basePositionUsd: number;
  maxPositionUsd: number;
  minPositionUsd: number;
  minLiquidityUsd: number;
  preferredLiquidityUsd: number;
  minVolume5mUsd: number;
  minVolume1hUsd: number;
  minVolume5mLiquidityRatio: number;
  minVolume1hLiquidityRatio: number;
  minVolume24hUsd: number;
  min5mTxns: number;
  min1hTxns: number;
  minMarketCapUsd: number;
  preferredMinMarketCapUsd: number;
  preferredMaxMarketCapUsd: number;
  maxBuyMarketCapUsd: number;
  absoluteMaxMarketCapUsd: number;
  minPairAgeMinutes: number;
  preferredMinPairAgeMinutes: number;
  preferredMaxPairAgeHours: number;
  maxPairAgeHours: number;
  minBuySellRatio5m: number;
  minBuySellRatio1h: number;
  maxBuySellRatioSuspicious: number;
  minPriceChange5m: number;
  maxPriceChange5m: number;
  minPriceChange1h: number;
  maxPriceChange1h: number;
  maxPriceChange24hForNewBuy: number;
  minSmartWalletBuys30m: number;
  minSmartWalletBuys2h: number;
  minAvgSmartWalletScore: number;
  minSmartWalletParserConfidence: number;
  maxSmartWalletSells30m: number;
  minSmartWalletNetFlowUsd: number;
  maxOpenPositions: number;
  maxBuysPerDay: number;
  maxDailyLossUsd: number;
  maxPortfolioMemeExposureUsd: number;
  buyCooldownMinutes: number;
  tokenRebuyCooldownMinutes: number;
  failedSignalCooldownMinutes: number;
  defaultStopLossPercent: number;
  takeProfit1Multiple: number;
  takeProfit1SellPercent: number;
  takeProfit2Multiple: number;
  takeProfit2SellPercent: number;
  takeProfit3Multiple: number;
  takeProfit3SellPercent: number;
  moonbagSellPercent: number;
};

let runtimeOverrides: Partial<BuyStrategyConfig> = {};

export function getBuyStrategyConfig(): BuyStrategyConfig {
  return {
    enabled: env.enableBuyStrategy,
    telegramEnabled: env.enableBuySignalTelegram,
    realAutoBuyEnabled: env.enableRealAutoBuy,
    paperBuyEnabled: env.enablePaperBuy,
    paperAllowMarketQualityWithoutConfirmation: env.paperAllowMarketQualityWithoutConfirmation,
    basePositionUsd: env.basePositionUsd,
    maxPositionUsd: Math.min(env.maxPositionUsd, 20),
    minPositionUsd: env.minPositionUsd,
    minLiquidityUsd: env.minLiquidityUsd,
    preferredLiquidityUsd: env.preferredLiquidityUsd,
    minVolume5mUsd: env.minVolume5mUsd,
    minVolume1hUsd: env.minVolume1hUsd,
    minVolume5mLiquidityRatio: env.minVolume5mLiquidityRatio,
    minVolume1hLiquidityRatio: env.minVolume1hLiquidityRatio,
    minVolume24hUsd: env.minVolume24hUsd,
    min5mTxns: env.min5mTxns,
    min1hTxns: env.min1hTxns,
    minMarketCapUsd: env.minMarketCapUsd,
    preferredMinMarketCapUsd: env.preferredMinMarketCapUsd,
    preferredMaxMarketCapUsd: env.preferredMaxMarketCapUsd,
    maxBuyMarketCapUsd: env.maxBuyMarketCapUsd,
    absoluteMaxMarketCapUsd: env.absoluteMaxMarketCapUsd,
    minPairAgeMinutes: env.minPairAgeMinutes,
    preferredMinPairAgeMinutes: env.preferredMinPairAgeMinutes,
    preferredMaxPairAgeHours: env.preferredMaxPairAgeHours,
    maxPairAgeHours: env.maxPairAgeHours,
    minBuySellRatio5m: env.minBuySellRatio5m,
    minBuySellRatio1h: env.minBuySellRatio1h,
    maxBuySellRatioSuspicious: env.maxBuySellRatioSuspicious,
    minPriceChange5m: env.minPriceChange5m,
    maxPriceChange5m: env.maxPriceChange5m,
    minPriceChange1h: env.minPriceChange1h,
    maxPriceChange1h: env.maxPriceChange1h,
    maxPriceChange24hForNewBuy: env.maxPriceChange24hForNewBuy,
    minSmartWalletBuys30m: env.minSmartWalletBuys30m,
    minSmartWalletBuys2h: env.minSmartWalletBuys2h,
    minAvgSmartWalletScore: env.minAvgSmartWalletScore,
    minSmartWalletParserConfidence: env.minSmartWalletParserConfidence,
    maxSmartWalletSells30m: env.maxSmartWalletSells30m,
    minSmartWalletNetFlowUsd: env.minSmartWalletNetFlowUsd,
    maxOpenPositions: env.maxOpenPositions,
    maxBuysPerDay: env.maxBuysPerDay,
    maxDailyLossUsd: env.maxDailyLossUsd,
    maxPortfolioMemeExposureUsd: env.maxPortfolioMemeExposureUsd,
    buyCooldownMinutes: env.alertCooldownMinutes,
    tokenRebuyCooldownMinutes: env.tokenRebuyCooldownMinutes,
    failedSignalCooldownMinutes: env.failedSignalCooldownMinutes,
    defaultStopLossPercent: env.defaultStopLossPercent,
    takeProfit1Multiple: env.takeProfit1Multiple,
    takeProfit1SellPercent: env.takeProfit1SellPercent,
    takeProfit2Multiple: env.takeProfit2Multiple,
    takeProfit2SellPercent: env.takeProfit2SellPercent,
    takeProfit3Multiple: env.takeProfit3Multiple,
    takeProfit3SellPercent: env.takeProfit3SellPercent,
    moonbagSellPercent: env.moonbagSellPercent,
    ...runtimeOverrides
  };
}

export function updateBuyStrategyRuntimeConfig(input: Partial<BuyStrategyConfig>) {
  const safe: Partial<BuyStrategyConfig> = {};
  if (input.basePositionUsd !== undefined) safe.basePositionUsd = Math.max(1, Math.min(input.basePositionUsd, 20));
  if (input.maxPositionUsd !== undefined) safe.maxPositionUsd = Math.max(1, Math.min(input.maxPositionUsd, 20));
  if (input.minPositionUsd !== undefined) safe.minPositionUsd = Math.max(1, Math.min(input.minPositionUsd, 20));
  if (input.minLiquidityUsd !== undefined) safe.minLiquidityUsd = Math.max(1_000, input.minLiquidityUsd);
  if (input.minVolume5mUsd !== undefined) safe.minVolume5mUsd = Math.max(0, input.minVolume5mUsd);
  if (input.minVolume1hUsd !== undefined) safe.minVolume1hUsd = Math.max(0, input.minVolume1hUsd);
  if (input.minVolume5mLiquidityRatio !== undefined) safe.minVolume5mLiquidityRatio = Math.max(0, Math.min(10, input.minVolume5mLiquidityRatio));
  if (input.minVolume1hLiquidityRatio !== undefined) safe.minVolume1hLiquidityRatio = Math.max(0, Math.min(10, input.minVolume1hLiquidityRatio));
  if (input.min5mTxns !== undefined) safe.min5mTxns = Math.max(1, Math.floor(input.min5mTxns));
  if (input.minMarketCapUsd !== undefined) safe.minMarketCapUsd = Math.max(1_000, input.minMarketCapUsd);
  if (input.maxBuyMarketCapUsd !== undefined) safe.maxBuyMarketCapUsd = Math.max(10_000, input.maxBuyMarketCapUsd);
  if (input.minSmartWalletBuys30m !== undefined) safe.minSmartWalletBuys30m = Math.max(1, Math.floor(input.minSmartWalletBuys30m));
  if (input.minAvgSmartWalletScore !== undefined) safe.minAvgSmartWalletScore = Math.max(0, Math.min(100, input.minAvgSmartWalletScore));
  if (input.maxOpenPositions !== undefined) safe.maxOpenPositions = Math.max(1, Math.min(Math.floor(input.maxOpenPositions), 20));
  if (input.maxBuysPerDay !== undefined) safe.maxBuysPerDay = Math.max(0, Math.min(Math.floor(input.maxBuysPerDay), 25));
  if (input.buyCooldownMinutes !== undefined) safe.buyCooldownMinutes = Math.max(1, Math.floor(input.buyCooldownMinutes));
  if (input.maxDailyLossUsd !== undefined) safe.maxDailyLossUsd = Math.max(0, input.maxDailyLossUsd);

  runtimeOverrides = { ...runtimeOverrides, ...safe };
  return getBuyStrategyConfig();
}
