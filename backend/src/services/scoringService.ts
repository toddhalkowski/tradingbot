import type { AlertRuleConfig } from "../config/alertRules.js";
import type { NormalizedDexPair } from "../integrations/dexScreener/dexScreenerTypes.js";
import { pairAgeMinutes } from "../utils/time.js";

export type SignalScore = {
  score: number;
  recommendation: "STRONG WATCH" | "WATCH" | "EARLY SIGNAL" | "WEAK SIGNAL" | "IGNORE";
  reasons: string[];
  riskWarnings: string[];
};

function clamp(value: number, min = 0, max = 100) {
  return Math.max(min, Math.min(max, value));
}

function recommendation(score: number): SignalScore["recommendation"] {
  if (score >= 85) return "STRONG WATCH";
  if (score >= 70) return "WATCH";
  if (score >= 55) return "EARLY SIGNAL";
  if (score >= 40) return "WEAK SIGNAL";
  return "IGNORE";
}

export const scoringService = {
  score(pair: NormalizedDexPair, rules: AlertRuleConfig): SignalScore {
    const total5mTxns = pair.buys5m + pair.sells5m;
    const total1hTxns = pair.buys1h + pair.sells1h;
    const buySellRatio = total5mTxns > 0 ? pair.buys5m / Math.max(1, pair.sells5m) : 0;
    const marketCap = pair.marketCap ?? pair.fdv ?? 0;
    const ageMinutes = pairAgeMinutes(pair.pairCreatedAt);

    const liquidityScore = clamp(((pair.liquidityUsd ?? 0) / Math.max(1, rules.minLiquidityUsd * 5)) * 20, 0, 20);
    const volumeScore = clamp((pair.volume5m / Math.max(1, rules.minVolume5mUsd * 5)) * 10 + (pair.volume1h / Math.max(1, rules.minVolume1hUsd * 4)) * 10, 0, 20);
    const transactionScore = clamp((total5mTxns / Math.max(1, rules.min5mTxns * 4)) * 10 + (total1hTxns / 200) * 5, 0, 15);
    const buyPressureScore = clamp((buySellRatio / 3) * 15, 0, 15);
    const momentumScore = clamp((pair.priceChange5m / 25) * 7 + (pair.priceChange1h / 60) * 8, 0, 15);
    const marketCapScore = marketCap >= rules.minMarketCapUsd && marketCap <= rules.maxMarketCapUsd ? 10 : 2;
    const metadataScore = clamp((pair.dexScreenerUrl ? 3 : 0) + (pair.websiteUrl ? 2 : 0) + (pair.twitterUrl ? 2 : 0) + (pair.telegramUrl ? 2 : 0) + Math.min(pair.boostAmount, 1), 0, 10);
    const ageScore = ageMinutes === null ? 2 : ageMinutes <= 240 ? 5 : 1;

    const riskPenalty =
      (pair.liquidityUsd ?? 0) < rules.minLiquidityUsd * 1.25 ? 8 : 0
      + (pair.priceChange5m < -20 ? 10 : 0)
      + (total5mTxns < rules.min5mTxns ? 8 : 0);

    const score = Math.round(clamp(liquidityScore + volumeScore + transactionScore + buyPressureScore + momentumScore + marketCapScore + metadataScore + ageScore - riskPenalty));
    const reasons: string[] = [];
    if ((pair.liquidityUsd ?? 0) >= rules.minLiquidityUsd) reasons.push("Liquidity above minimum");
    if (pair.volume5m >= rules.minVolume5mUsd || pair.volume1h >= rules.minVolume1hUsd) reasons.push("Volume increasing");
    if (buySellRatio >= rules.minBuySellRatio) reasons.push("Buy pressure detected");
    if (total5mTxns >= rules.min5mTxns) reasons.push("Active pair");
    if (marketCap >= rules.minMarketCapUsd && marketCap <= rules.maxMarketCapUsd) reasons.push("Market cap inside configured range");

    return {
      score,
      recommendation: recommendation(score),
      reasons,
      riskWarnings: ["High-risk meme coin", "Personal alert only. Not financial advice."]
    };
  }
};
