import type { DexScreenerBoostedToken, DexScreenerPair, DexScreenerTokenProfile } from "../../../../shared/types.js";
import { env } from "../../config/env.js";
import { isTemporaryHttpError, withRetry } from "../../utils/retry.js";
import type { DexDiscoveryEvent, NormalizedDexPair } from "./dexScreenerTypes.js";
import { bestPairForToken, normalizeDexPair } from "./dexScreenerNormalizer.js";

type SearchResponse = {
  pairs?: DexScreenerPair[];
};

async function fetchJson<T>(path: string, timeoutMs = env.dexRequestTimeoutMs): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${env.dexScreenerApiBaseUrl}${path}`, {
      headers: { Accept: "application/json" },
      signal: controller.signal
    });

    if (!response.ok) {
      throw new Error(`DEX Screener request failed: ${response.status}`);
    }

    return (await response.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}

function uniqueEvents(events: DexDiscoveryEvent[]) {
  const seen = new Set<string>();
  return events.filter((event) => {
    const key = `${event.chainId}:${event.tokenAddress}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export const dexScreenerClient = {
  async getLatestTokenProfiles() {
    return fetchJson<DexScreenerTokenProfile[]>("/token-profiles/latest/v1");
  },

  async getLatestBoostedTokens() {
    return fetchJson<DexScreenerBoostedToken[]>("/token-boosts/latest/v1");
  },

  async getTopBoostedTokens() {
    return fetchJson<DexScreenerBoostedToken[]>("/token-boosts/top/v1");
  },

  async getCommunityTakeovers() {
    return fetchJson<DexScreenerTokenProfile[]>("/token-profiles/latest/v1").catch(() => [] as DexScreenerTokenProfile[]);
  },

  async searchPairs(query = "solana meme") {
    const data = await fetchJson<SearchResponse>(`/latest/dex/search?q=${encodeURIComponent(query)}`);
    return data.pairs ?? [];
  },

  async getPairsByTokenAddresses(chainId: string, tokenAddresses: string[]) {
    if (tokenAddresses.length === 0) return [];
    const batch = tokenAddresses.slice(0, 30).join(",");
    return fetchJson<DexScreenerPair[]>(`/tokens/v1/${encodeURIComponent(chainId)}/${encodeURIComponent(batch)}`);
  },

  async getTokenPairs(chainId: string, tokenAddress: string) {
    return fetchJson<DexScreenerPair[]>(`/token-pairs/v1/${encodeURIComponent(chainId)}/${encodeURIComponent(tokenAddress)}`);
  },

  async discoverSolanaEvents(): Promise<DexDiscoveryEvent[]> {
    const receivedAt = Date.now();
    const [latestBoosted, topBoosted, profiles, searchPairs] = await Promise.all([
      this.getLatestBoostedTokens().catch(() => [] as DexScreenerBoostedToken[]),
      this.getTopBoostedTokens().catch(() => [] as DexScreenerBoostedToken[]),
      this.getLatestTokenProfiles().catch(() => [] as DexScreenerTokenProfile[]),
      this.searchPairs("solana meme").catch(() => [] as DexScreenerPair[])
    ]);

    return uniqueEvents([
      ...latestBoosted
        .filter((token) => token.chainId === env.alertChainId)
        .map((token) => ({ chainId: token.chainId, tokenAddress: token.tokenAddress, source: "boosted_latest" as const, receivedAt })),
      ...topBoosted
        .filter((token) => token.chainId === env.alertChainId)
        .map((token) => ({ chainId: token.chainId, tokenAddress: token.tokenAddress, source: "boosted_top" as const, receivedAt })),
      ...profiles
        .filter((token) => token.chainId === env.alertChainId)
        .map((token) => ({ chainId: token.chainId, tokenAddress: token.tokenAddress, source: "profile_latest" as const, receivedAt })),
      ...searchPairs
        .filter((pair) => pair.chainId === env.alertChainId)
        .map((pair) => ({ chainId: pair.chainId, tokenAddress: pair.baseToken.address, source: "search" as const, receivedAt }))
    ]).slice(0, 30);
  },

  async enrichToken(chainId: string, tokenAddress: string): Promise<NormalizedDexPair | null> {
    const { value: pairs } = await withRetry(() => this.getTokenPairs(chainId, tokenAddress), {
      retries: 1,
      delayMs: 250,
      shouldRetry: isTemporaryHttpError
    });
    const bestPair = bestPairForToken(pairs);
    return bestPair ? normalizeDexPair(bestPair) : null;
  },

  async enrichTokenBatch(chainId: string, tokenAddresses: string[]): Promise<NormalizedDexPair[]> {
    const { value: pairs } = await withRetry(() => this.getPairsByTokenAddresses(chainId, tokenAddresses), {
      retries: 1,
      delayMs: 250,
      shouldRetry: isTemporaryHttpError
    });
    const bestByToken = new Map<string, DexScreenerPair>();
    for (const pair of pairs.filter((item) => item.chainId === chainId)) {
      const current = bestByToken.get(pair.baseToken.address);
      if (!current || (pair.liquidity?.usd ?? 0) > (current.liquidity?.usd ?? 0)) {
        bestByToken.set(pair.baseToken.address, pair);
      }
    }
    return Array.from(bestByToken.values()).map(normalizeDexPair);
  }
};
