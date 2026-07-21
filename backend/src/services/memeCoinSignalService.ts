import type { AlertRuleConfig } from "../config/alertRules.js";
import type { NormalizedDexPair } from "../integrations/dexScreener/dexScreenerTypes.js";

const blacklist = new Set<string>();

export type FilterResult = {
  passed: boolean;
  reasons: string[];
};

export const memeCoinSignalService = {
  passesFilters(pair: NormalizedDexPair, rules: AlertRuleConfig): FilterResult {
    const reasons: string[] = [];
    const marketCap = pair.marketCap ?? pair.fdv ?? 0;
    const total5mTxns = pair.buys5m + pair.sells5m;
    const buySellRatio = pair.sells5m > 0 ? pair.buys5m / pair.sells5m : pair.buys5m > 0 ? pair.buys5m : 0;

    if (pair.chainId !== rules.chainId) reasons.push("Wrong chain");
    if (!pair.pairAddress) reasons.push("Missing pair address");
    if (!pair.priceUsd) reasons.push("Missing price");
    if (!pair.liquidityUsd) reasons.push("Missing liquidity");
    if (!marketCap) reasons.push("Missing market cap/FDV");
    if (blacklist.has(`${pair.chainId}:${pair.tokenAddress}`)) reasons.push("Blacklisted token");
    if ((pair.liquidityUsd ?? 0) < rules.minLiquidityUsd) reasons.push("Liquidity below minimum");
    if (pair.volume5m < rules.minVolume5mUsd) reasons.push("5m volume below minimum");
    if (pair.volume1h < rules.minVolume1hUsd) reasons.push("1h volume below minimum");
    if (marketCap < rules.minMarketCapUsd || marketCap > rules.maxMarketCapUsd) reasons.push("Market cap outside configured range");
    if (total5mTxns < rules.min5mTxns) reasons.push("5m transaction activity below minimum");
    if (buySellRatio < rules.minBuySellRatio) reasons.push("Buy/sell ratio below minimum");

    return {
      passed: reasons.length === 0,
      reasons
    };
  }
};
