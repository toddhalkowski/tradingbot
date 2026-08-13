import { mockData } from "./mockDataFallback.js";
import type {
  Coin,
  DexScreenerBoostedToken,
  DexScreenerPair,
  DexScreenerTokenProfile,
  MarketDataPayload,
  RiskLevel
} from "../../../shared/types.js";
import { env } from "../config/env.js";

type SearchResponse = {
  schemaVersion?: string;
  pairs?: DexScreenerPair[];
};

const SOLANA_CHAIN_ID = "solana";
const DEFAULT_TRENDING_QUERY = "solana meme";

function scoreRisk(pair: DexScreenerPair): RiskLevel {
  const liquidity = pair.liquidity?.usd ?? 0;
  const volume = pair.volume?.h24 ?? 0;
  const change = Math.abs(pair.priceChange?.h24 ?? 0);

  if (liquidity < 25_000 || change > 80) return "Extreme";
  if (liquidity < 100_000 || volume < 50_000 || change > 45) return "High";
  if (liquidity < 500_000 || change > 20) return "Medium";
  return "Low";
}

function confidenceFromPair(pair: DexScreenerPair): number {
  const liquidityScore = Math.min((pair.liquidity?.usd ?? 0) / 20_000, 35);
  const volumeScore = Math.min((pair.volume?.h24 ?? 0) / 40_000, 30);
  const boostScore = Math.min((pair.boosts?.active ?? 0) * 4, 15);
  const txnScore = Math.min(((pair.txns?.h24?.buys ?? 0) + (pair.txns?.h24?.sells ?? 0)) / 20, 20);
  return Math.round(Math.max(10, Math.min(99, liquidityScore + volumeScore + boostScore + txnScore)));
}

function pairToCoin(pair: DexScreenerPair): Coin {
  const price = Number(pair.priceUsd ?? 0);
  const createdAt = pair.pairCreatedAt ? new Date(pair.pairCreatedAt).toISOString() : new Date().toISOString();

  return {
    id: pair.baseToken.address,
    name: pair.baseToken.name,
    symbol: pair.baseToken.symbol,
    contractAddress: pair.baseToken.address,
    chainId: pair.chainId,
    dexId: pair.dexId,
    pairAddress: pair.pairAddress,
    dexUrl: pair.url,
    dataSource: "dexscreener",
    priceNative: pair.priceNative,
    boosts: pair.boosts?.active ?? 0,
    pairCreatedAt: createdAt,
    price,
    marketCap: pair.marketCap ?? pair.fdv ?? 0,
    liquidity: pair.liquidity?.usd ?? 0,
    volume24h: pair.volume?.h24 ?? 0,
    change24h: pair.priceChange?.h24 ?? 0,
    holderCount: null,
    holderCountSource: "unavailable",
    smartWalletCount: confidenceFromPair(pair),
    riskLevel: scoreRisk(pair),
    createdAt,
    updatedAt: new Date().toISOString()
  };
}

function uniqueByAddress<T extends { tokenAddress: string; chainId: string }>(items: T[]) {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.chainId}:${item.tokenAddress}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function bestPairByToken(pairs: DexScreenerPair[]) {
  const byAddress = new Map<string, DexScreenerPair>();

  for (const pair of pairs) {
    const current = byAddress.get(pair.baseToken.address);
    const currentLiquidity = current?.liquidity?.usd ?? 0;
    const pairLiquidity = pair.liquidity?.usd ?? 0;
    if (!current || pairLiquidity > currentLiquidity) {
      byAddress.set(pair.baseToken.address, pair);
    }
  }

  return Array.from(byAddress.values());
}

async function fetchJson<T>(path: string): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.dexScreenerTimeoutMs);

  try {
    const response = await fetch(`${env.dexScreenerApiUrl}${path}`, {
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

export const dexScreenerService = {
  async getLatestTokenProfiles() {
    return fetchJson<DexScreenerTokenProfile[]>("/token-profiles/latest/v1");
  },

  async getLatestBoostedTokens() {
    return fetchJson<DexScreenerBoostedToken[]>("/token-boosts/latest/v1");
  },

  async getTopBoostedTokens() {
    return fetchJson<DexScreenerBoostedToken[]>("/token-boosts/top/v1");
  },

  async searchPairs(query = DEFAULT_TRENDING_QUERY) {
    const data = await fetchJson<SearchResponse>(`/latest/dex/search?q=${encodeURIComponent(query)}`);
    return data.pairs ?? [];
  },

  async getTokenPairs(chainId: string, tokenAddress: string) {
    return fetchJson<DexScreenerPair[]>(`/token-pairs/v1/${encodeURIComponent(chainId)}/${encodeURIComponent(tokenAddress)}`);
  },

  async getPairsByTokenAddresses(chainId: string, tokenAddresses: string[]) {
    if (tokenAddresses.length === 0) return [];
    const batch = tokenAddresses.slice(0, 30).join(",");
    return fetchJson<DexScreenerPair[]>(`/tokens/v1/${encodeURIComponent(chainId)}/${encodeURIComponent(batch)}`);
  },

  async getTrendingSolanaTokens() {
    const [topBoosted, searchPairs] = await Promise.all([
      this.getTopBoostedTokens().catch(() => [] as DexScreenerBoostedToken[]),
      this.searchPairs(DEFAULT_TRENDING_QUERY).catch(() => [] as DexScreenerPair[])
    ]);

    const solanaBoosted = uniqueByAddress(topBoosted)
      .filter((token) => token.chainId === SOLANA_CHAIN_ID)
      .slice(0, 20);

    const boostedPairs = await this.getPairsByTokenAddresses(
      SOLANA_CHAIN_ID,
      solanaBoosted.map((token) => token.tokenAddress)
    ).catch(() => [] as DexScreenerPair[]);

    const allPairs = [...boostedPairs, ...searchPairs.filter((pair) => pair.chainId === SOLANA_CHAIN_ID)];
    const rankedPairs = bestPairByToken(allPairs)
      .sort((a, b) => (b.volume?.h24 ?? 0) + (b.liquidity?.usd ?? 0) - ((a.volume?.h24 ?? 0) + (a.liquidity?.usd ?? 0)))
      .slice(0, 24);

    return rankedPairs.map(pairToCoin);
  },

  async getTokenDetail(tokenAddress: string) {
    const pairs = await this.getTokenPairs(SOLANA_CHAIN_ID, tokenAddress);
    const bestPair = bestPairByToken(pairs).sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0];
    return bestPair ? pairToCoin(bestPair) : undefined;
  },

  async getMarketData(): Promise<MarketDataPayload> {
    const [tokenProfiles, boostedTokens, topBoostedTokens, trendingTokens] = await Promise.all([
      this.getLatestTokenProfiles(),
      this.getLatestBoostedTokens(),
      this.getTopBoostedTokens(),
      this.getTrendingSolanaTokens()
    ]);

    return {
      dataSource: "dexscreener",
      tokenProfiles,
      boostedTokens,
      topBoostedTokens,
      trendingTokens,
      updatedAt: new Date().toISOString()
    };
  },

  fallbackMarketData(warning: string): MarketDataPayload {
    return {
      dataSource: "mock",
      tokenProfiles: [],
      boostedTokens: [],
      topBoostedTokens: [],
      trendingTokens: mockData.coins,
      updatedAt: new Date().toISOString(),
      warning
    };
  }
};
