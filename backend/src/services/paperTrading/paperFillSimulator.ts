import type { PaperTradingConfig } from "../../config/paperTradingConfig.js";
import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";

export type PaperFillSimulation = {
  marketPriceUsd: number;
  fillPriceUsd: number;
  notionalUsd: number;
  tokenAmount: number;
  feeUsd: number;
  slippageBps: number;
};

export function simulatePaperBuyFill(pair: NormalizedDexPair, notionalUsd: number, config: PaperTradingConfig): PaperFillSimulation {
  if (!pair.priceUsd || pair.priceUsd <= 0) throw new Error("Cannot paper-buy without a valid live DEX Screener price.");
  const fillPriceUsd = pair.priceUsd * (1 + config.buySlippageBps / 10_000);
  const feeUsd = notionalUsd * (config.tradingFeeBps / 10_000);
  const spendableUsd = Math.max(0, notionalUsd - feeUsd);
  return {
    marketPriceUsd: pair.priceUsd,
    fillPriceUsd,
    notionalUsd,
    tokenAmount: spendableUsd / fillPriceUsd,
    feeUsd,
    slippageBps: config.buySlippageBps
  };
}

export function simulatePaperSellFill(pair: NormalizedDexPair, tokenAmount: number, config: PaperTradingConfig): PaperFillSimulation {
  if (!pair.priceUsd || pair.priceUsd <= 0) throw new Error("Cannot paper-sell without a valid live DEX Screener price.");
  const fillPriceUsd = pair.priceUsd * (1 - config.sellSlippageBps / 10_000);
  const grossUsd = tokenAmount * fillPriceUsd;
  const feeUsd = grossUsd * (config.tradingFeeBps / 10_000);
  return {
    marketPriceUsd: pair.priceUsd,
    fillPriceUsd,
    notionalUsd: Math.max(0, grossUsd - feeUsd),
    tokenAmount,
    feeUsd,
    slippageBps: config.sellSlippageBps
  };
}
