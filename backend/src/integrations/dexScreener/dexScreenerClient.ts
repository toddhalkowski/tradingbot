import type { DexScreenerBoostedToken, DexScreenerPair, DexScreenerTokenProfile } from "../../../../shared/types.js";
import { env } from "../../config/env.js";
import { isTemporaryHttpError, withRetry } from "../../utils/retry.js";
import type { DexDiscoveryEvent, NormalizedDexPair } from "./dexScreenerTypes.js";
import { bestPairForToken, normalizeDexPair } from "./dexScreenerNormalizer.js";

type SearchResponse = {
  pairs?: DexScreenerPair[];
};

async function fetchJson<T>(path: string, timeoutMs = env.dexRequestTimeoutMs, parentSignal?: AbortSignal): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const signal = parentSignal ? AbortSignal.any([controller.signal, parentSignal]) : controller.signal;

  try {
    const response = await fetch(`${env.dexScreenerApiBaseUrl}${path}`, {
      headers: { Accept: "application/json" },
      signal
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
  const seen = new Map<string, DexDiscoveryEvent>();
  for (const event of events) {
    const key = `${event.chainId}:${event.tokenAddress}`;
    const current = seen.get(key);
    if (current) {
      current.sources = Array.from(new Set([...current.sources, ...event.sources]));
    } else {
      seen.set(key, { ...event, sources: [...event.sources] });
    }
  }
  return Array.from(seen.values());
}

export const dexScreenerClient = {
  async getLatestTokenProfiles(signal?: AbortSignal) {
    return fetchJson<DexScreenerTokenProfile[]>("/token-profiles/latest/v1", env.dexRequestTimeoutMs, signal);
  },

  async getLatestBoostedTokens(signal?: AbortSignal) {
    return fetchJson<DexScreenerBoostedToken[]>("/token-boosts/latest/v1", env.dexRequestTimeoutMs, signal);
  },

  async getTopBoostedTokens(signal?: AbortSignal) {
    return fetchJson<DexScreenerBoostedToken[]>("/token-boosts/top/v1", env.dexRequestTimeoutMs, signal);
  },

  async getCommunityTakeovers() {
    return fetchJson<DexScreenerTokenProfile[]>("/token-profiles/latest/v1").catch(() => [] as DexScreenerTokenProfile[]);
  },

  async searchPairs(query = "solana meme", signal?: AbortSignal) {
    const data = await fetchJson<SearchResponse>(`/latest/dex/search?q=${encodeURIComponent(query)}`, env.dexRequestTimeoutMs, signal);
    return data.pairs ?? [];
  },

  async getPairsByTokenAddresses(chainId: string, tokenAddresses: string[], signal?: AbortSignal) {
    if (tokenAddresses.length === 0) return [];
    const batch = tokenAddresses.slice(0, 30).join(",");
    return fetchJson<DexScreenerPair[]>(`/tokens/v1/${encodeURIComponent(chainId)}/${encodeURIComponent(batch)}`, env.dexRequestTimeoutMs, signal);
  },

  async getTokenPairs(chainId: string, tokenAddress: string) {
    return fetchJson<DexScreenerPair[]>(`/token-pairs/v1/${encodeURIComponent(chainId)}/${encodeURIComponent(tokenAddress)}`);
  },

  async discoverSolanaEvents(
    searchQueries: string[] = ["solana meme"],
    options: { recoveryMode?: boolean; signal?: AbortSignal } = {}
  ): Promise<DexDiscoveryEvent[]> {
    const receivedAt = Date.now();
    const [latestBoosted, topBoosted, profiles, ...searchResults] = await Promise.all([
      this.getLatestBoostedTokens(options.signal).catch(() => [] as DexScreenerBoostedToken[]),
      this.getTopBoostedTokens(options.signal).catch(() => [] as DexScreenerBoostedToken[]),
      this.getLatestTokenProfiles(options.signal).catch(() => [] as DexScreenerTokenProfile[]),
      ...searchQueries.map((query) => this.searchPairs(query, options.signal).catch(() => [] as DexScreenerPair[]))
    ]);

    // Keep discovery balanced. A single source (especially top boosts) can be
    // dominated by older tokens and crowd fresh profiles/search results out.
    return uniqueEvents([
      ...latestBoosted
        .slice(0, options.recoveryMode ? 50 : 20)
        .filter((token) => token.chainId === env.alertChainId)
        .map((token) => ({ chainId: token.chainId, tokenAddress: token.tokenAddress, source: "boosted_latest", sources: ["boosted_latest"], receivedAt })),
      ...profiles
        .slice(0, options.recoveryMode ? 50 : 20)
        .filter((token) => token.chainId === env.alertChainId)
        .map((token) => ({ chainId: token.chainId, tokenAddress: token.tokenAddress, source: "profile_latest", sources: ["profile_latest"], receivedAt })),
      ...searchResults.flatMap((pairs, index) => {
        const source = `search:${searchQueries[index]}`;
        return pairs
          .slice(0, options.recoveryMode ? 20 : 12)
          .filter((pair) => pair.chainId === env.alertChainId)
          .map((pair) => ({ chainId: pair.chainId, tokenAddress: pair.baseToken.address, source, sources: [source], receivedAt }));
      }),
      ...topBoosted
        .slice(0, options.recoveryMode ? 12 : 8)
        .filter((token) => token.chainId === env.alertChainId)
        .map((token) => ({ chainId: token.chainId, tokenAddress: token.tokenAddress, source: "boosted_top", sources: ["boosted_top"], receivedAt }))
    ]);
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

  async enrichTokenBatch(chainId: string, tokenAddresses: string[], signal?: AbortSignal): Promise<NormalizedDexPair[]> {
    const { value: pairs } = await withRetry(() => {
      signal?.throwIfAborted();
      return this.getPairsByTokenAddresses(chainId, tokenAddresses, signal);
    }, {
      retries: 1,
      delayMs: 250,
      shouldRetry: (error) => !signal?.aborted && isTemporaryHttpError(error)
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
