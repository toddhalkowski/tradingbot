"use client";

import { useEffect, useMemo, useState } from "react";
import type { Timeframe } from "@/components/ui/timeframe-toggle";
import { CoinsFilterBar } from "./CoinsFilterBar";
import { CoinsScreenerHeader } from "./CoinsScreenerHeader";
import { CompactCoinsTable } from "./CompactCoinsTable";
import { DataSourceStatusPill } from "./DataSourceStatusPill";
import type { CoinFilter, CoinSort, ScreenerCoin } from "./coin-types";

function numberValue(value?: number | null) {
  return value === null || value === undefined || Number.isNaN(value) ? Number.NEGATIVE_INFINITY : value;
}

function coinAgeMs(coin: ScreenerCoin, nowMs: number) {
  if (!coin.pairCreatedAt) return Number.POSITIVE_INFINITY;
  const timestamp = new Date(coin.pairCreatedAt).getTime();
  if (Number.isNaN(timestamp)) return Number.POSITIVE_INFINITY;
  return nowMs - timestamp;
}

function timeframeVolume(coin: ScreenerCoin, timeframe: Timeframe) {
  if (timeframe === "5M") return coin.volume5m ?? coin.volume24h;
  if (timeframe === "1H") return coin.volume1h ?? coin.volume24h;
  if (timeframe === "6H") return coin.volume6h ?? coin.volume24h;
  return coin.volume24h;
}

function timeframeChange(coin: ScreenerCoin, timeframe: Timeframe) {
  if (timeframe === "5M") return coin.priceChange5m;
  if (timeframe === "1H") return coin.priceChange1h;
  if (timeframe === "6H") return coin.priceChange6h;
  return coin.change24h;
}

function txnCount(coin: ScreenerCoin) {
  if (coin.buys24h === null || coin.buys24h === undefined || coin.sells24h === null || coin.sells24h === undefined) {
    return Number.NEGATIVE_INFINITY;
  }
  return coin.buys24h + coin.sells24h;
}

function isNewPair(coin: ScreenerCoin, nowMs: number) {
  const age = coinAgeMs(coin, nowMs);
  return Number.isFinite(age) && age <= 7 * 24 * 60 * 60 * 1000;
}

function matchesFilter(coin: ScreenerCoin, filter: CoinFilter, nowMs: number) {
  switch (filter) {
    case "Trending":
      return coin.smartWalletCount >= 60 || coin.volume24h >= 25_000 || coin.liquidity >= 50_000;
    case "New Pairs":
      return isNewPair(coin, nowMs);
    case "Gainers":
      return coin.change24h > 0;
    case "Losers":
      return coin.change24h < 0;
    case "High Volume":
      return coin.volume24h >= 100_000;
    case "High Liquidity":
      return coin.liquidity >= 50_000;
    case "High Signal Score":
      return coin.smartWalletCount >= 70;
    case "Watchlist":
      return coin.isFavorite === true;
    default:
      return true;
  }
}

function sortValue(coin: ScreenerCoin, sort: CoinSort, timeframe: Timeframe, nowMs: number) {
  switch (sort) {
    case "Signal Score":
      return numberValue(coin.smartWalletCount);
    case "Volume":
      return numberValue(timeframeVolume(coin, timeframe));
    case "Liquidity":
      return numberValue(coin.liquidity);
    case "Market Cap":
      return numberValue(coin.marketCap);
    case "5M Change":
      return numberValue(coin.priceChange5m);
    case "1H Change":
      return numberValue(coin.priceChange1h);
    case "Age":
      return -coinAgeMs(coin, nowMs);
    case "Txns":
      return txnCount(coin);
    default:
      return 0;
  }
}

function getLastUpdated(coins: ScreenerCoin[], nowMs: number) {
  const timestamps = coins
    .map((coin) => new Date(coin.updatedAt).getTime())
    .filter((timestamp) => !Number.isNaN(timestamp));

  if (!timestamps.length) return "N/A";

  const latest = Math.max(...timestamps);
  const seconds = Math.max(0, Math.floor((nowMs - latest) / 1000));

  if (seconds < 10) return "just now";
  if (seconds < 60) return `${seconds}s ago`;

  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  return new Date(latest).toISOString().slice(0, 10);
}

export function CoinsScreenerPage({ coins, renderedAt }: { coins: ScreenerCoin[]; renderedAt: number }) {
  const [query, setQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<CoinFilter>("Trending");
  const [timeframe, setTimeframe] = useState<Timeframe>("24H");
  const [sort, setSort] = useState<CoinSort>("Signal Score");
  const [nowMs, setNowMs] = useState(renderedAt);

  useEffect(() => {
    setNowMs(Date.now());
    const interval = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(interval);
  }, []);

  const filteredCoins = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return coins
      .filter((coin) => {
        if (!normalizedQuery) return true;
        return [coin.name, coin.symbol, coin.contractAddress, coin.pairAddress]
          .filter(Boolean)
          .some((value) => value?.toLowerCase().includes(normalizedQuery));
      })
      .filter((coin) => matchesFilter(coin, activeFilter, nowMs))
      .sort((a, b) => sortValue(b, sort, timeframe, nowMs) - sortValue(a, sort, timeframe, nowMs));
  }, [activeFilter, coins, nowMs, query, sort, timeframe]);

  const lastUpdated = getLastUpdated(coins, nowMs);

  return (
    <div className="relative space-y-3 pb-14">
      <CoinsScreenerHeader query={query} onQueryChange={setQuery} lastUpdated={lastUpdated} />
      <CoinsFilterBar
        activeFilter={activeFilter}
        onFilterChange={setActiveFilter}
        timeframe={timeframe}
        onTimeframeChange={setTimeframe}
        sort={sort}
        onSortChange={setSort}
        resultCount={filteredCoins.length}
      />
      <CompactCoinsTable coins={filteredCoins} sort={sort} onSortChange={setSort} nowMs={nowMs} />
      <DataSourceStatusPill lastSync={lastUpdated} />
    </div>
  );
}
