import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import { RiskBadge, StatusBadge } from "@/components/ui/status-badge";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import type { EnrichedPosition } from "./portfolio-types";
import { SystemAwareEmpty } from "@/components/system/system-aware-empty";

const numberFormat = new Intl.NumberFormat("en-US");

export function ActivePositionsTable({ positions }: { positions: EnrichedPosition[] }) {
  return (
    <GlassCard>
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.24em] text-cyan-200/70">Active positions</p>
          <h2 className="mt-2 text-xl font-semibold text-white">Paper position terminal</h2>
        </div>
        <StatusBadge label="Sortable controls coming later" tone="slate" />
      </div>
      <div className="overflow-hidden rounded-2xl border border-cyan-300/10">
        <div className="max-h-[520px] overflow-auto">
          <table className="w-full min-w-[1280px] text-left text-sm">
            <thead className="sticky top-0 z-10 bg-slate-950 text-xs uppercase tracking-[0.18em] text-slate-500">
              <tr>
                <th className="px-4 py-4">Token</th>
                <th className="px-4 py-4">Entry</th>
                <th className="px-4 py-4">Current</th>
                <th className="px-4 py-4">Size</th>
                <th className="px-4 py-4">Allocation</th>
                <th className="px-4 py-4">Unrealized</th>
                <th className="px-4 py-4">Realized</th>
                <th className="px-4 py-4">24h</th>
                <th className="px-4 py-4">Liquidity</th>
                <th className="px-4 py-4">Volume 1h</th>
                <th className="px-4 py-4">Signal</th>
                <th className="px-4 py-4">Risk</th>
                <th className="px-4 py-4">Dex</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-cyan-300/10">
              {positions.length === 0 ? (
                <tr>
                  <td colSpan={13}>
                    <SystemAwareEmpty kind="positions" />
                  </td>
                </tr>
              ) : null}
              {positions.map((position) => {
                const coin = position.coin;
                return (
                  <tr key={position.holding.id} className="bg-black/25 transition hover:bg-cyan-300/5">
                    <td className="px-4 py-4">
                      <Link href={`/coins/${coin?.id ?? position.holding.coinId}`} className="font-semibold text-cyan-100 hover:text-cyan-200">
                        {coin?.name ?? "Unknown"} <span className="text-slate-500">{coin?.symbol ?? ""}</span>
                      </Link>
                    </td>
                    <td className="px-4 py-4 font-mono text-slate-300">{formatCurrency(position.holding.averageBuyPrice, 8)}</td>
                    <td className="px-4 py-4 font-mono text-white">{formatCurrency(position.holding.currentPrice, 8)}</td>
                    <td className="px-4 py-4 font-mono text-slate-300">{numberFormat.format(position.holding.amount)}</td>
                    <td className="px-4 py-4 font-mono text-slate-300">{position.allocationPercent.toFixed(1)}%</td>
                    <td className={position.holding.unrealizedPnl >= 0 ? "px-4 py-4 font-mono text-emerald-200" : "px-4 py-4 font-mono text-red-200"}>
                      {formatCurrency(position.holding.unrealizedPnl, 2)}
                    </td>
                    <td className="px-4 py-4 font-mono text-slate-300">{formatCurrency(position.holding.realizedPnl, 2)}</td>
                    <td className={coin && coin.change24h >= 0 ? "px-4 py-4 font-mono text-emerald-200" : "px-4 py-4 font-mono text-red-200"}>{coin ? formatPercent(coin.change24h) : "N/A"}</td>
                    <td className="px-4 py-4 font-mono text-slate-300">{coin ? formatCurrency(coin.liquidity) : "N/A"}</td>
                    <td className="px-4 py-4 font-mono text-slate-300">{coin ? formatCurrency(coin.volume24h / 24) : "N/A"}</td>
                    <td className="px-4 py-4"><StatusBadge label={`${position.signalScore}%`} tone={position.signalScore > 65 ? "green" : "cyan"} /></td>
                    <td className="px-4 py-4">{coin ? <RiskBadge risk={coin.riskLevel} /> : "N/A"}</td>
                    <td className="px-4 py-4">
                      {coin?.dexUrl ? (
                        <a href={coin.dexUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-cyan-200 hover:text-cyan-100">
                          Open <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : (
                        "N/A"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </GlassCard>
  );
}
