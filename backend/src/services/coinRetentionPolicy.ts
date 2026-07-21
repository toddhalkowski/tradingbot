import type { Coin } from "../../../shared/types.js";

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export type CoinContext = {
  isTrending?: boolean;
  purchasedByTrackedWallet?: boolean;
  isInPortfolio?: boolean;
  isFavorite?: boolean;
  isTracked?: boolean;
};

export type RetentionDecision = {
  shouldStore: boolean;
  shouldStorePriceHistory: boolean;
  reasons: string[];
  isProtected: boolean;
};

export function isListedWithinDays(coin: Pick<Coin, "pairCreatedAt">, days: number) {
  if (!coin.pairCreatedAt) return false;
  const listedAt = new Date(coin.pairCreatedAt).getTime();
  if (Number.isNaN(listedAt)) return false;
  return Date.now() - listedAt <= days * 24 * 60 * 60 * 1000;
}

export function looksLikeSpamOrInactive(coin: Pick<Coin, "name" | "symbol" | "liquidity" | "volume24h" | "marketCap">) {
  const label = `${coin.name} ${coin.symbol}`.toLowerCase();
  const spamWords = ["test", "spam", "rug", "scam", "fake", "airdrop", "claim", "http://", "https://"];
  const hasSpamWord = spamWords.some((word) => label.includes(word));
  const inactive = coin.liquidity < 1_000 && coin.volume24h < 100 && coin.marketCap < 25_000;
  return hasSpamWord || inactive;
}

export function classifyCoinForIngestion(coin: Coin, context: CoinContext = {}): RetentionDecision {
  const reasons: string[] = [];

  if (coin.marketCap >= 100_000 && coin.marketCap <= 25_000_000) reasons.push("market_cap_in_target_range");
  if (coin.liquidity > 50_000) reasons.push("liquidity_above_50k");
  if (coin.volume24h > 25_000) reasons.push("volume_24h_above_25k");
  if (isListedWithinDays(coin, 7)) reasons.push("listed_within_7_days");
  if (context.isTrending) reasons.push("trending_on_dex_screener");
  if (context.purchasedByTrackedWallet) reasons.push("purchased_by_tracked_wallet");
  if (context.isInPortfolio) reasons.push("in_portfolio");
  if (context.isFavorite) reasons.push("favorited");
  if (context.isTracked) reasons.push("manually_tracked");

  const isProtected = Boolean(
    context.purchasedByTrackedWallet || context.isInPortfolio || context.isFavorite || context.isTracked
  );

  return {
    shouldStore: reasons.length > 0 && !looksLikeSpamOrInactive(coin),
    shouldStorePriceHistory: isProtected,
    reasons,
    isProtected
  };
}

export function shouldDeleteCoin(input: {
  liquidity: number;
  volume24h: number;
  lastActivityAt: Date;
  isSpam: boolean;
  isTracked: boolean;
  isFavorite: boolean;
  isInPortfolio: boolean;
  purchasedByTrackedWallet: boolean;
}) {
  const isProtected = input.isTracked || input.isFavorite || input.isInPortfolio || input.purchasedByTrackedWallet;
  if (isProtected) return false;

  const noActivityFor30Days = Date.now() - input.lastActivityAt.getTime() > THIRTY_DAYS_MS;
  const lowLiquidity = input.liquidity < 10_000;
  const nearZeroVolume = input.volume24h < 1_000;

  return input.isSpam || noActivityFor30Days || lowLiquidity || nearZeroVolume;
}
