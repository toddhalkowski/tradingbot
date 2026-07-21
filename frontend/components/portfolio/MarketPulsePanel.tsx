import Link from "next/link";
import type { ReactNode } from "react";
import { GlassCard } from "@/components/ui/glass-card";
import { RiskBadge } from "@/components/ui/status-badge";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import type { Coin } from "@shared/types";

export function MarketPulsePanel({ coins }: { coins: Coin[] }) {
  const volumeSpikes = [...coins].sort((a, b) => b.volume24h - a.volume24h).slice(0, 5);
  const gainers = [...coins].sort((a, b) => b.change24h - a.change24h).slice(0, 5);
  const highRisk = coins.filter((coin) => coin.riskLevel === "High" || coin.riskLevel === "Extreme").slice(0, 5);

  return (
    <GlassCard>
      <p className="text-xs uppercase tracking-[0.24em] text-cyan-200/70">Market pulse</p>
      <h2 className="mt-2 text-xl font-semibold text-white">DEX Screener terminal feed</h2>
      <div className="mt-5 grid gap-4 xl:grid-cols-3">
        <Feed title="Volume spikes" coins={volumeSpikes} metric={(coin) => formatCurrency(coin.volume24h)} />
        <Feed title="5m/24h gainers" coins={gainers} metric={(coin) => formatPercent(coin.change24h)} />
        <Feed title="High-risk tokens" coins={highRisk} metric={(coin) => <RiskBadge risk={coin.riskLevel} />} />
      </div>
    </GlassCard>
  );
}

function Feed({ title, coins, metric }: { title: string; coins: Coin[]; metric: (coin: Coin) => ReactNode }) {
  return (
    <div className="rounded-2xl border border-cyan-300/10 bg-black/25 p-4">
      <p className="text-xs uppercase tracking-[0.18em] text-slate-500">{title}</p>
      <div className="mt-4 space-y-3">
        {coins.map((coin) => (
          <Link key={coin.id} href={`/coins/${coin.id}`} className="flex items-center justify-between gap-3 rounded-xl bg-slate-950/60 px-3 py-2 transition hover:bg-cyan-300/5">
            <span>
              <span className="font-semibold text-white">{coin.symbol}</span>
              <span className="ml-2 text-xs text-slate-500">{coin.name}</span>
            </span>
            <span className="font-mono text-sm text-cyan-100">{metric(coin)}</span>
          </Link>
        ))}
        {coins.length === 0 ? <p className="text-sm text-slate-500">Waiting for data</p> : null}
      </div>
    </div>
  );
}
