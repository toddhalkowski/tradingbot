import { dexScreenerClient } from "../../integrations/dexScreener/dexScreenerClient.js";
import { normalizeDexPair } from "../../integrations/dexScreener/dexScreenerNormalizer.js";

export type GlobalRegime = "RISK_ON" | "NEUTRAL" | "RISK_OFF" | "UNKNOWN";
export type GlobalMarketContext = {
  solRegime: GlobalRegime;
  solPriceChange5m: number | null;
  solPriceChange1h: number | null;
  observedAt: string;
};

let cached: { expiresAt: number; value: GlobalMarketContext } | null = null;

export async function getGlobalMarketContext(now = Date.now()): Promise<GlobalMarketContext> {
  if (cached && cached.expiresAt > now) return cached.value;
  try {
    const pairs = (await dexScreenerClient.searchPairs("SOL USDC"))
      .filter((pair) => pair.chainId === "solana" && pair.baseToken.symbol.toUpperCase() === "SOL")
      .map(normalizeDexPair)
      .sort((a, b) => (b.liquidityUsd ?? 0) - (a.liquidityUsd ?? 0));
    const sol = pairs[0];
    const solRegime: GlobalRegime = !sol
      ? "UNKNOWN"
      : sol.priceChange5m <= -2 || sol.priceChange1h <= -5
        ? "RISK_OFF"
        : sol.priceChange5m >= 0.5 && sol.priceChange1h >= 1
          ? "RISK_ON"
          : "NEUTRAL";
    const value = {
      solRegime,
      solPriceChange5m: sol?.priceChange5m ?? null,
      solPriceChange1h: sol?.priceChange1h ?? null,
      observedAt: new Date(now).toISOString()
    };
    cached = { expiresAt: now + 2 * 60_000, value };
    return value;
  } catch {
    return {
      solRegime: "UNKNOWN",
      solPriceChange5m: null,
      solPriceChange1h: null,
      observedAt: new Date(now).toISOString()
    };
  }
}
