"use client";

import { useRouter } from "next/navigation";
import { ExternalLinkIconButton } from "@/components/ui/external-link-icon-button";
import { compactUsd } from "@/lib/utils/compact-usd";
import { CoinChangeCell } from "./CoinChangeCell";
import { CoinRiskBadge } from "./CoinRiskBadge";
import { CoinSignalBadge } from "./CoinSignalBadge";
import { CoinTokenCell } from "./CoinTokenCell";
import type { ScreenerCoin } from "./coin-types";

function ageLabel(pairCreatedAt: string | undefined, nowMs: number) {
  if (!pairCreatedAt) return "N/A";
  const timestamp = new Date(pairCreatedAt).getTime();
  if (Number.isNaN(timestamp)) return "N/A";
  const minutes = Math.max(0, Math.floor((nowMs - timestamp) / 60_000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

function txnsLabel(coin: ScreenerCoin) {
  const buys = coin.buys24h;
  const sells = coin.sells24h;
  if (buys === null || buys === undefined || sells === null || sells === undefined) return "N/A";
  return `${buys}/${sells}`;
}

export function CoinTableRow({ coin, nowMs }: { coin: ScreenerCoin; nowMs: number }) {
  const router = useRouter();
  const href = `/coins/${coin.id}`;

  return (
    <>
      <tr
        onClick={() => router.push(href)}
        className="hidden h-14 cursor-pointer border-b border-cyan-300/8 bg-black/25 transition hover:bg-cyan-300/[0.055] lg:table-row"
      >
        <td className="px-3 py-2"><CoinTokenCell coin={coin} /></td>
        <td className="px-3 py-2 text-right font-mono text-xs text-slate-400">{ageLabel(coin.pairCreatedAt, nowMs)}</td>
        <td className="px-3 py-2 text-right font-mono text-xs text-slate-400">{txnsLabel(coin)}</td>
        <td className="px-3 py-2 text-right font-mono text-xs text-slate-300">{compactUsd(coin.volume24h)}</td>
        <td className="px-3 py-2 text-right font-mono text-xs text-slate-300">{compactUsd(coin.liquidity)}</td>
        <td className="px-3 py-2 text-right font-mono text-xs text-slate-300">{compactUsd(coin.marketCap)}</td>
        <td className="px-3 py-2 text-right"><CoinChangeCell value={coin.priceChange5m} /></td>
        <td className="px-3 py-2 text-right"><CoinChangeCell value={coin.priceChange1h} /></td>
        <td className="px-3 py-2 text-right"><CoinChangeCell value={coin.priceChange6h} /></td>
        <td className="px-3 py-2 text-right"><CoinChangeCell value={coin.change24h} /></td>
        <td className="px-3 py-2 text-right"><CoinSignalBadge score={coin.smartWalletCount} /></td>
        <td className="px-3 py-2 text-right"><CoinRiskBadge risk={coin.riskLevel} /></td>
        <td className="px-3 py-2 text-right"><ExternalLinkIconButton href={coin.dexUrl} label={`Open ${coin.symbol} on DEX Screener`} /></td>
      </tr>

      <tr
        onClick={() => router.push(href)}
        className="cursor-pointer border-b border-cyan-300/8 bg-black/25 transition hover:bg-cyan-300/[0.055] lg:hidden"
      >
        <td colSpan={13} className="px-3 py-3">
          <div className="flex items-start justify-between gap-3">
            <CoinTokenCell coin={coin} />
            <div className="text-right">
              <CoinChangeCell value={coin.change24h} />
            </div>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 text-[11px]">
            <div><p className="text-slate-600">Liq</p><p className="font-mono text-slate-300">{compactUsd(coin.liquidity)}</p></div>
            <div><p className="text-slate-600">Vol</p><p className="font-mono text-slate-300">{compactUsd(coin.volume24h)}</p></div>
            <div><p className="text-slate-600">MCap</p><p className="font-mono text-slate-300">{compactUsd(coin.marketCap)}</p></div>
          </div>
          <div className="mt-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CoinSignalBadge score={coin.smartWalletCount} />
              <CoinRiskBadge risk={coin.riskLevel} />
              <span className="font-mono text-xs text-slate-500">{ageLabel(coin.pairCreatedAt, nowMs)}</span>
            </div>
            <ExternalLinkIconButton href={coin.dexUrl} label={`Open ${coin.symbol} on DEX Screener`} />
          </div>
        </td>
      </tr>
    </>
  );
}
