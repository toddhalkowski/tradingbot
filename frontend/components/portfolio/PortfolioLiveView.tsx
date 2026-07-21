"use client";

import { useCallback, useEffect, useState } from "react";
import type { Coin } from "@shared/types";
import { PortfolioCommandCenter } from "./PortfolioCommandCenter";
import type { PortfolioData } from "./portfolio-types";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
const DEFAULT_REFRESH_MS = 15_000;

function withAllocation(data: PortfolioData): PortfolioData {
  return {
    ...data,
    allocation:
      data.allocation.length > 0
        ? data.allocation
        : data.holdings.map((holding) => {
            const coin = data.coins.find((item) => item.id === holding.coinId);
            return {
              label: coin?.symbol ?? "Unknown",
              value: holding.amount * holding.currentPrice
            };
          })
  };
}

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Request failed with status ${response.status}`);
  }
  return (await response.json()) as T;
}

export function PortfolioLiveView({
  initialData,
  initialMarketCoins,
  refreshMs = DEFAULT_REFRESH_MS
}: {
  initialData: PortfolioData;
  initialMarketCoins: Coin[];
  refreshMs?: number;
}) {
  const [data, setData] = useState(() => withAllocation(initialData));
  const [marketCoins, setMarketCoins] = useState(initialMarketCoins.length > 0 ? initialMarketCoins : initialData.coins);
  const [status, setStatus] = useState("Live paper-trading data refreshes every 15 seconds.");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const [portfolio, coins] = await Promise.all([
        getJson<PortfolioData>("/api/portfolio"),
        getJson<Coin[]>("/api/coins")
      ]);
      const nextData = withAllocation(portfolio);
      setData(nextData);
      setMarketCoins(coins.length > 0 ? coins : nextData.coins);
      setRefreshError(null);
      setStatus(`Updated after latest paper-trading check.`);
    } catch {
      setRefreshError("Live refresh paused. Showing the latest portfolio data already loaded.");
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const interval = window.setInterval(() => void refresh(), refreshMs);
    return () => window.clearInterval(interval);
  }, [refresh, refreshMs]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-cyan-300/10 bg-slate-950/70 px-4 py-3 text-sm text-slate-300 shadow-[0_18px_60px_rgba(8,13,28,0.35)] sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-semibold text-white">Portfolio is connected to paper-trading activity.</p>
          <p className="mt-1 text-xs text-slate-400">{refreshError ?? status}</p>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={isRefreshing}
          className="rounded-xl border border-cyan-300/20 bg-cyan-300/10 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-cyan-100 transition hover:border-cyan-200/40 hover:bg-cyan-300/15 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isRefreshing ? "Refreshing" : "Refresh now"}
        </button>
      </div>
      <PortfolioCommandCenter data={data} marketCoins={marketCoins} />
    </div>
  );
}
