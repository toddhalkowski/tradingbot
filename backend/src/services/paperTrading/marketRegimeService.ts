import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";

export type MarketRegime =
  | "BREAKOUT"
  | "HEALTHY_TREND"
  | "WEAKENING_MOMENTUM"
  | "DISTRIBUTION"
  | "LIQUIDITY_CRISIS"
  | "QUIET";

export type MarketRegimeAssessment = {
  regime: MarketRegime;
  confidence: number;
  reasons: string[];
  metrics: {
    priceAcceleration: number;
    buySellRatio5m: number;
    buySellRatio1h: number;
    volumeVelocity: number;
    liquidityChangeFromEntryPct: number;
    walletFlow: number;
  };
};

function ratio(buys: number, sells: number) {
  return buys / Math.max(1, sells);
}

function round(value: number) {
  return Math.round(value * 100) / 100;
}

export function classifyMarketRegime(input: {
  pair: NormalizedDexPair;
  entryLiquidityUsd?: number | null;
  smartWalletBuys15m?: number;
  smartWalletSells15m?: number;
}): MarketRegimeAssessment {
  const { pair } = input;
  const buySellRatio5m = ratio(pair.buys5m, pair.sells5m);
  const buySellRatio1h = ratio(pair.buys1h, pair.sells1h);
  const priceAcceleration = pair.priceChange5m - pair.priceChange1h / 12;
  const volumeVelocity = pair.volume5m / Math.max(1, pair.volume1h / 12);
  const liquidityChangeFromEntryPct =
    input.entryLiquidityUsd && pair.liquidityUsd
      ? ((pair.liquidityUsd - input.entryLiquidityUsd) / input.entryLiquidityUsd) * 100
      : 0;
  const walletFlow = (input.smartWalletBuys15m ?? 0) - (input.smartWalletSells15m ?? 0);
  const metrics = {
    priceAcceleration: round(priceAcceleration),
    buySellRatio5m: round(buySellRatio5m),
    buySellRatio1h: round(buySellRatio1h),
    volumeVelocity: round(volumeVelocity),
    liquidityChangeFromEntryPct: round(liquidityChangeFromEntryPct),
    walletFlow
  };

  if (liquidityChangeFromEntryPct <= -35) {
    return { regime: "LIQUIDITY_CRISIS", confidence: 95, reasons: ["Liquidity has fallen at least 35% from entry."], metrics };
  }
  if ((buySellRatio5m < 0.65 && pair.priceChange5m < -5) || walletFlow <= -2) {
    return {
      regime: "DISTRIBUTION",
      confidence: walletFlow <= -2 ? 90 : 82,
      reasons: ["Sell pressure is dominating short-term flow.", ...(walletFlow <= -2 ? ["Tracked wallets are net sellers."] : [])],
      metrics
    };
  }
  if (pair.priceChange5m >= 8 && priceAcceleration > 3 && buySellRatio5m >= 1.4 && volumeVelocity >= 1.25) {
    return { regime: "BREAKOUT", confidence: 84, reasons: ["Price, transaction flow, and volume are accelerating together."], metrics };
  }
  if (pair.priceChange5m > 0 && pair.priceChange1h > 0 && buySellRatio5m >= 1.05) {
    return { regime: "HEALTHY_TREND", confidence: 74, reasons: ["Short- and medium-term momentum remain positive with supportive order flow."], metrics };
  }
  if (pair.priceChange1h > 5 && (pair.priceChange5m < 0 || buySellRatio5m < 0.9 || volumeVelocity < 0.65)) {
    return { regime: "WEAKENING_MOMENTUM", confidence: 78, reasons: ["The one-hour trend is positive, but short-term participation is fading."], metrics };
  }
  return { regime: "QUIET", confidence: 62, reasons: ["No decisive trend, distribution, or liquidity emergency is present."], metrics };
}

