import type { Coin } from "@shared/types";

export type ScreenerCoin = Coin & {
  imageUrl?: string | null;
  volume5m?: number | null;
  volume1h?: number | null;
  volume6h?: number | null;
  priceChange5m?: number | null;
  priceChange1h?: number | null;
  priceChange6h?: number | null;
  buys5m?: number | null;
  sells5m?: number | null;
  buys1h?: number | null;
  sells1h?: number | null;
  buys24h?: number | null;
  sells24h?: number | null;
  isFavorite?: boolean;
};

export type CoinFilter =
  | "Trending"
  | "New Pairs"
  | "Gainers"
  | "Losers"
  | "High Volume"
  | "High Liquidity"
  | "High Signal Score"
  | "Watchlist";

export type CoinSort =
  | "Signal Score"
  | "Volume"
  | "Liquidity"
  | "Market Cap"
  | "5M Change"
  | "1H Change"
  | "Age"
  | "Txns";
