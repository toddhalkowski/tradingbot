import type { DexScreenerPair } from "../../../../shared/types.js";
import { safeNumber } from "../../utils/numberFormat.js";
import type { NormalizedDexPair } from "./dexScreenerTypes.js";

function linkUrl(pair: DexScreenerPair, type: string) {
  const links = (pair as DexScreenerPair & { info?: { websites?: Array<{ url?: string }>; socials?: Array<{ type?: string; url?: string }> } }).info;
  if (type === "website") return links?.websites?.find((item) => item.url)?.url;
  return links?.socials?.find((item) => item.type?.toLowerCase() === type)?.url;
}

export function normalizeDexPair(pair: DexScreenerPair): NormalizedDexPair {
  const info = (pair as DexScreenerPair & { info?: { imageUrl?: string } }).info;
  const pairCreatedAt = pair.pairCreatedAt ? new Date(pair.pairCreatedAt) : null;

  return {
    chainId: pair.chainId,
    dexId: pair.dexId,
    pairAddress: pair.pairAddress,
    tokenAddress: pair.baseToken.address,
    tokenName: pair.baseToken.name,
    tokenSymbol: pair.baseToken.symbol,
    quoteTokenSymbol: pair.quoteToken?.symbol,
    imageUrl: info?.imageUrl,
    websiteUrl: linkUrl(pair, "website"),
    twitterUrl: linkUrl(pair, "twitter"),
    telegramUrl: linkUrl(pair, "telegram"),
    dexScreenerUrl: pair.url,
    priceUsd: pair.priceUsd ? safeNumber(pair.priceUsd, 0) : null,
    priceNative: pair.priceNative,
    liquidityUsd: pair.liquidity?.usd ?? null,
    liquidityBase: pair.liquidity?.base ?? null,
    liquidityQuote: pair.liquidity?.quote ?? null,
    fdv: pair.fdv ?? null,
    marketCap: pair.marketCap ?? null,
    volume5m: pair.volume?.m5 ?? 0,
    volume1h: pair.volume?.h1 ?? 0,
    volume6h: pair.volume?.h6 ?? 0,
    volume24h: pair.volume?.h24 ?? 0,
    buys5m: pair.txns?.m5?.buys ?? 0,
    sells5m: pair.txns?.m5?.sells ?? 0,
    buys1h: pair.txns?.h1?.buys ?? 0,
    sells1h: pair.txns?.h1?.sells ?? 0,
    buys24h: pair.txns?.h24?.buys ?? 0,
    sells24h: pair.txns?.h24?.sells ?? 0,
    priceChange5m: pair.priceChange?.m5 ?? 0,
    priceChange1h: pair.priceChange?.h1 ?? 0,
    priceChange6h: pair.priceChange?.h6 ?? 0,
    priceChange24h: pair.priceChange?.h24 ?? 0,
    boostAmount: pair.boosts?.active ?? 0,
    pairCreatedAt: pairCreatedAt && !Number.isNaN(pairCreatedAt.getTime()) ? pairCreatedAt : null,
    observedAtMs: Date.now(),
    rawPayload: pair
  };
}

export function bestPairForToken(pairs: DexScreenerPair[]) {
  return pairs
    .filter((pair) => pair.chainId === "solana")
    .sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0];
}
