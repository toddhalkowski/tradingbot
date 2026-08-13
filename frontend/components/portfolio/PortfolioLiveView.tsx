"use client";

import { useCallback, useEffect, useState } from "react";
import type { Coin } from "@shared/types";
import { PortfolioCommandCenter } from "./PortfolioCommandCenter";
import type { DecisionTickerItem } from "./AIDecisionTicker";
import type { PortfolioData } from "./portfolio-types";

const API_URL = "/backend-api";
const DEFAULT_REFRESH_MS = 15_000;

type BuySignalSummary = {
  id: string;
  tokenSymbol?: string | null;
  recommendation?: string | null;
  setupType?: string | null;
  rejectionReason?: string | null;
  buyScore?: number | null;
};

function toTickerItems(signals: BuySignalSummary[]): DecisionTickerItem[] {
  const seen = new Set<string>();
  return signals.flatMap((signal) => {
    const symbol = signal.tokenSymbol?.trim();
    const reason = signal.rejectionReason?.trim();
    if (!symbol || !reason || seen.has(`${symbol}:${reason}`)) return [];
    if (/wallet.*more data|provider polling|no valid dex screener pair/i.test(reason)) return [];
    seen.add(`${symbol}:${reason}`);
    const action = signal.recommendation === "BUY_NOW"
      ? "verified entry"
      : signal.setupType && signal.setupType !== "NONE"
        ? `${signal.setupType.replaceAll("_", " ").toLowerCase()} · observing`
        : "rejected";
    return [{
      id: signal.id,
      symbol,
      action,
      reason: reason.replace(/\.$/, ""),
      tone: signal.recommendation === "BUY_NOW" ? "green" : signal.setupType && signal.setupType !== "NONE" ? "violet" : "rose"
    } satisfies DecisionTickerItem];
  }).slice(0, 8);
}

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
  const [decisions, setDecisions] = useState<DecisionTickerItem[]>([]);

  const refresh = useCallback(async () => {
    try {
      const [portfolio, coins, signals] = await Promise.all([
        getJson<PortfolioData>("/portfolio?cohort=current"),
        getJson<Coin[]>("/coins"),
        getJson<BuySignalSummary[]>("/buy-signals")
      ]);
      const nextData = withAllocation(portfolio);
      setData(nextData);
      setMarketCoins(coins.length > 0 ? coins : nextData.coins);
      setDecisions(toTickerItems(signals));
    } catch {
      // Preserve the latest successfully loaded dashboard state.
    }
  }, []);

  useEffect(() => {
    void refresh();
    const interval = window.setInterval(() => void refresh(), refreshMs);
    const manualRefresh = () => void refresh();
    window.addEventListener("ares:refresh", manualRefresh);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("ares:refresh", manualRefresh);
    };
  }, [refresh, refreshMs]);

  return (
    <div>
      <PortfolioCommandCenter data={data} marketCoins={marketCoins} decisions={decisions} />
    </div>
  );
}
