import type { PaperTradingConfig } from "../../config/paperTradingConfig.js";
import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";

export type PaperFillSimulation = {
  status: "FILLED" | "PARTIAL" | "FAILED" | "REJECTED_STALE";
  failureReason: string | null;
  marketPriceUsd: number;
  fillPriceUsd: number;
  requestedNotionalUsd: number;
  notionalUsd: number;
  tokenAmount: number;
  feeUsd: number;
  tradingFeeUsd: number;
  networkFeeUsd: number;
  routingFeeUsd: number;
  slippageBps: number;
  baseSlippageBps: number;
  volatilitySlippageBps: number;
  priceImpactBps: number;
  liquidityDeteriorationBps: number;
  fillRatio: number;
  quoteAgeMs: number;
  canExitAtDisplayedPrice: boolean;
  failureProbability: number;
  partialFillProbability: number;
};

type ExecutionOptions = {
  nowMs?: number;
  seed?: string;
  referenceLiquidityUsd?: number | null;
  urgency?: "low" | "medium" | "high" | "emergency";
};

function hashUnit(seed: string) {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) / 4_294_967_296;
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function baseSimulation(
  side: "BUY" | "SELL",
  pair: NormalizedDexPair,
  requestedNotionalUsd: number,
  config: PaperTradingConfig,
  options: ExecutionOptions
) {
  if (!pair.priceUsd || pair.priceUsd <= 0) throw new Error(`Cannot paper-${side.toLowerCase()} without a valid live DEX Screener price.`);
  const now = options.nowMs ?? Date.now();
  const quoteAgeMs = Math.max(0, now - (pair.observedAtMs ?? now));
  const liquidityUsd = Math.max(pair.liquidityUsd ?? 0, 1);
  const quoteSideLiquidity = Math.max(liquidityUsd / 2, 1);
  const priceImpactBps = Math.round(clamp(requestedNotionalUsd / (quoteSideLiquidity + requestedNotionalUsd) * 10_000, 0, 5_000));
  const volatility = Math.abs(pair.priceChange5m) + Math.abs(pair.priceChange1h / 12 - pair.priceChange5m);
  const volatilitySlippageBps = Math.round(clamp(volatility * 7, 0, 800));
  const baseSlippageBps = side === "BUY" ? config.buySlippageBps : config.sellSlippageBps;
  const liquidityChangePercent = options.referenceLiquidityUsd && pair.liquidityUsd
    ? (pair.liquidityUsd - options.referenceLiquidityUsd) / options.referenceLiquidityUsd * 100
    : 0;
  const liquidityDeteriorationBps = side === "SELL" && liquidityChangePercent < 0
    ? Math.round(clamp(Math.abs(liquidityChangePercent) * 12, 0, 1_200))
    : 0;
  const urgencyBps = side === "SELL"
    ? options.urgency === "emergency" ? 250 : options.urgency === "high" ? 100 : 0
    : 0;
  const slippageBps = Math.round(clamp(
    baseSlippageBps + volatilitySlippageBps + priceImpactBps + liquidityDeteriorationBps + urgencyBps,
    0,
    config.maxExecutionSlippageBps
  ));
  const liquidityStress = clamp(requestedNotionalUsd / quoteSideLiquidity, 0, 1);
  const collapseStress = side === "SELL" ? clamp(Math.abs(Math.min(liquidityChangePercent, 0)) / 100, 0, 0.8) : 0;
  const failureProbability = clamp(0.005 + liquidityStress * 0.25 + volatility / 100 * 0.08 + collapseStress * 0.25, 0.005, 0.45);
  const partialFillProbability = clamp(0.01 + liquidityStress * 0.35 + volatility / 100 * 0.12 + collapseStress * 0.3, 0.01, 0.5);
  const random = hashUnit(`${options.seed ?? pair.tokenAddress}:${side}:${pair.priceUsd}:${pair.volume5m}:${pair.buys5m}:${pair.sells5m}`);
  const stale = quoteAgeMs > config.maxMarketDataAgeSeconds * 1_000;
  const failed = !stale && random < failureProbability;
  const partial = !stale && !failed && random < failureProbability + partialFillProbability;
  const fillRatio = stale || failed ? 0 : partial ? clamp(0.35 + hashUnit(`${options.seed}:partial`) * 0.5, 0.35, 0.85) : 1;
  const status = stale ? "REJECTED_STALE" : failed ? "FAILED" : partial ? "PARTIAL" : "FILLED";
  const canExitAtDisplayedPrice =
    side === "SELL" &&
    status === "FILLED" &&
    slippageBps <= config.maxExecutionSlippageBps * 0.5 &&
    priceImpactBps < 500 &&
    liquidityDeteriorationBps < 600;
  return {
    status,
    failureReason: stale
      ? `Market quote is ${Math.round(quoteAgeMs / 1000)}s old.`
      : failed
        ? "Simulated route/fill failure under current liquidity and volatility."
        : null,
    marketPriceUsd: pair.priceUsd,
    requestedNotionalUsd,
    slippageBps,
    baseSlippageBps,
    volatilitySlippageBps,
    priceImpactBps,
    liquidityDeteriorationBps,
    fillRatio,
    quoteAgeMs,
    canExitAtDisplayedPrice,
    failureProbability,
    partialFillProbability
  } as const;
}

export function simulatePaperBuyFill(
  pair: NormalizedDexPair,
  notionalUsd: number,
  config: PaperTradingConfig,
  options: ExecutionOptions = {}
): PaperFillSimulation {
  const execution = baseSimulation("BUY", pair, notionalUsd, config, options);
  const executedBudgetUsd = notionalUsd * execution.fillRatio;
  const tradingFeeUsd = executedBudgetUsd * config.tradingFeeBps / 10_000;
  const routingFeeUsd = executedBudgetUsd * config.routingFeeBps / 10_000;
  const networkFeeUsd = execution.fillRatio > 0 ? config.networkFeeUsd : 0;
  const feeUsd = tradingFeeUsd + routingFeeUsd + networkFeeUsd;
  const fillPriceUsd = execution.marketPriceUsd * (1 + execution.slippageBps / 10_000);
  const spendableUsd = Math.max(0, executedBudgetUsd - feeUsd);
  return {
    ...execution,
    fillPriceUsd,
    notionalUsd: executedBudgetUsd,
    tokenAmount: spendableUsd / fillPriceUsd,
    feeUsd,
    tradingFeeUsd,
    networkFeeUsd,
    routingFeeUsd
  };
}

export function simulatePaperSellFill(
  pair: NormalizedDexPair,
  tokenAmount: number,
  config: PaperTradingConfig,
  options: ExecutionOptions = {}
): PaperFillSimulation {
  if (!pair.priceUsd || pair.priceUsd <= 0) throw new Error("Cannot paper-sell without a valid live DEX Screener price.");
  const requestedNotionalUsd = tokenAmount * pair.priceUsd;
  const execution = baseSimulation("SELL", pair, requestedNotionalUsd, config, options);
  const filledTokenAmount = tokenAmount * execution.fillRatio;
  const fillPriceUsd = execution.marketPriceUsd * (1 - execution.slippageBps / 10_000);
  const grossUsd = filledTokenAmount * fillPriceUsd;
  const tradingFeeUsd = grossUsd * config.tradingFeeBps / 10_000;
  const routingFeeUsd = grossUsd * config.routingFeeBps / 10_000;
  const networkFeeUsd = execution.fillRatio > 0 ? config.networkFeeUsd : 0;
  const feeUsd = tradingFeeUsd + routingFeeUsd + networkFeeUsd;
  return {
    ...execution,
    fillPriceUsd,
    notionalUsd: Math.max(0, grossUsd - feeUsd),
    tokenAmount: filledTokenAmount,
    feeUsd,
    tradingFeeUsd,
    networkFeeUsd,
    routingFeeUsd
  };
}
