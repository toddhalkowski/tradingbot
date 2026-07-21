"use client";

import { SlidersHorizontal } from "lucide-react";
import { TimeframeToggle, type Timeframe } from "@/components/ui/timeframe-toggle";
import { cn } from "@/lib/utils/cn";
import type { CoinFilter, CoinSort } from "./coin-types";

const filters: CoinFilter[] = [
  "Trending",
  "New Pairs",
  "Gainers",
  "Losers",
  "High Volume",
  "High Liquidity",
  "High Signal Score",
  "Watchlist"
];

const sortOptions: CoinSort[] = [
  "Signal Score",
  "Volume",
  "Liquidity",
  "Market Cap",
  "5M Change",
  "1H Change",
  "Age",
  "Txns"
];

export function CoinsFilterBar({
  activeFilter,
  onFilterChange,
  timeframe,
  onTimeframeChange,
  sort,
  onSortChange,
  resultCount
}: {
  activeFilter: CoinFilter;
  onFilterChange: (filter: CoinFilter) => void;
  timeframe: Timeframe;
  onTimeframeChange: (timeframe: Timeframe) => void;
  sort: CoinSort;
  onSortChange: (sort: CoinSort) => void;
  resultCount: number;
}) {
  return (
    <section className="rounded-2xl border border-cyan-300/10 bg-black/45 p-2.5">
      <div className="flex flex-col gap-2 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {filters.map((filter) => (
            <button
              key={filter}
              type="button"
              onClick={() => onFilterChange(filter)}
              className={cn(
                "rounded-lg border border-transparent px-2.5 py-1.5 text-xs font-semibold text-slate-400 transition hover:border-cyan-300/15 hover:bg-cyan-300/5 hover:text-white",
                activeFilter === filter && "border-cyan-300/30 bg-cyan-300/12 text-cyan-100"
              )}
            >
              {filter}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between xl:justify-end">
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500">Range</span>
            <TimeframeToggle value={timeframe} onChange={onTimeframeChange} />
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-500">
            <SlidersHorizontal className="h-3.5 w-3.5 text-slate-600" />
            Sort
            <select
              value={sort}
              onChange={(event) => onSortChange(event.target.value as CoinSort)}
              className="rounded-xl border border-cyan-300/10 bg-slate-950/80 px-3 py-2 text-xs font-semibold text-slate-200 outline-none transition focus:border-cyan-300/40"
            >
              {sortOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>

          <div className="whitespace-nowrap rounded-xl border border-cyan-300/10 bg-slate-950/70 px-3 py-2 font-mono text-xs text-slate-500">
            {resultCount} tokens
          </div>
        </div>
      </div>
    </section>
  );
}
