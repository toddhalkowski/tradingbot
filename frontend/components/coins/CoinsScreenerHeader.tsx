"use client";

import { RefreshCw, Search } from "lucide-react";

export function CoinsScreenerHeader({
  query,
  onQueryChange,
  lastUpdated
}: {
  query: string;
  onQueryChange: (value: string) => void;
  lastUpdated: string;
}) {
  return (
    <section className="rounded-2xl border border-cyan-300/10 bg-black/55 p-3 md:p-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <p className="text-xs uppercase tracking-[0.24em] text-cyan-200/70">Coins</p>
          <h1 className="mt-1 text-xl font-semibold text-white">Live Solana meme coin screener</h1>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="flex min-w-[260px] items-center gap-2 rounded-xl border border-cyan-300/10 bg-slate-950/80 px-3 py-2">
            <Search className="h-4 w-4 text-slate-500" />
            <input
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              placeholder="Search token, symbol, contract"
              className="w-full bg-transparent text-sm text-white outline-none placeholder:text-slate-600"
            />
          </div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-cyan-300/15 bg-cyan-400/10 px-3 py-2 text-xs font-semibold text-cyan-100 transition hover:bg-cyan-400/20"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <div className="whitespace-nowrap rounded-xl border border-cyan-300/10 bg-slate-950/70 px-3 py-2 font-mono text-xs text-slate-400">
            Updated {lastUpdated}
          </div>
        </div>
      </div>
    </section>
  );
}
