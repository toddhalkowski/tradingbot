"use client";

import { Copy } from "lucide-react";
import type { MouseEvent } from "react";
import { formatCurrency } from "@/lib/utils/format";
import type { ScreenerCoin } from "./coin-types";

function compactPrice(value?: number | null) {
  if (value === null || value === undefined || Number.isNaN(value)) return "N/A";
  return formatCurrency(value, Math.abs(value) < 1 ? 8 : 4);
}

export function CoinTokenCell({ coin }: { coin: ScreenerCoin }) {
  const initials = (coin.symbol || coin.name || "?").slice(0, 2).toUpperCase();

  async function copyAddress(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    await navigator.clipboard.writeText(coin.contractAddress);
  }

  return (
    <div className="flex min-w-[250px] max-w-[320px] items-center gap-2.5 overflow-hidden">
      {coin.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={coin.imageUrl} alt="" className="h-7 w-7 rounded-full border border-cyan-300/15 object-cover" />
      ) : (
        <div className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-cyan-300/15 bg-cyan-400/10 font-mono text-[10px] font-bold text-cyan-100">
          {initials}
        </div>
      )}
      <div className="min-w-0 flex-1 overflow-hidden">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="min-w-0 truncate whitespace-nowrap font-semibold text-white">${coin.symbol}</span>
          <button
            type="button"
            aria-label="Copy contract address"
            title="Copy contract address"
            onClick={copyAddress}
            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-slate-500 transition hover:bg-cyan-300/10 hover:text-cyan-200"
          >
            <Copy className="h-3 w-3" />
          </button>
        </div>
        <p className="truncate whitespace-nowrap text-[11px] text-slate-500">{coin.name}</p>
        <p className="whitespace-nowrap font-mono text-[11px] font-semibold text-cyan-100">{compactPrice(coin.price)}</p>
      </div>
    </div>
  );
}
