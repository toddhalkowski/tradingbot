import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";

export function getMarketCap(pair: NormalizedDexPair) {
  return pair.marketCap ?? pair.fdv ?? null;
}

export function getPairAgeMinutes(pair: NormalizedDexPair, now = new Date()) {
  if (!pair.pairCreatedAt) return null;
  return Math.max(0, Math.floor((now.getTime() - pair.pairCreatedAt.getTime()) / 60_000));
}

export function getBuyPressure(pair: NormalizedDexPair) {
  const total5m = pair.buys5m + pair.sells5m;
  const total1h = pair.buys1h + pair.sells1h;
  return {
    total5m,
    total1h,
    buySellRatio5m: pair.buys5m / Math.max(pair.sells5m, 1),
    buySellRatio1h: pair.buys1h / Math.max(pair.sells1h, 1),
    buyPressure5m: pair.buys5m / Math.max(total5m, 1),
    buyPressure1h: pair.buys1h / Math.max(total1h, 1)
  };
}
