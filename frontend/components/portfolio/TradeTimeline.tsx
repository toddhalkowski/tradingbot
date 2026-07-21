import { GlassCard } from "@/components/ui/glass-card";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatCurrency } from "@/lib/utils/format";
import type { Coin, Trade } from "@shared/types";

const numberFormat = new Intl.NumberFormat("en-US");

function formatDateTime(value: string) {
  const timestamp = new Date(value).getTime();
  if (Number.isNaN(timestamp)) return "N/A";
  return new Date(timestamp).toISOString().replace("T", " ").slice(0, 16);
}

export function TradeTimeline({ trades, coins }: { trades: Trade[]; coins: Coin[] }) {
  return (
    <GlassCard>
      <p className="text-xs uppercase tracking-[0.24em] text-cyan-200/70">Trade timeline</p>
      <h2 className="mt-2 text-xl font-semibold text-white">Paper execution events</h2>
      <div className="mt-5 space-y-3">
        {trades.slice(0, 8).map((trade) => {
          const coin = coins.find((item) => item.id === trade.coinId);
          return (
            <div key={trade.id} className="grid gap-3 rounded-2xl border border-cyan-300/10 bg-slate-950/55 p-4 sm:grid-cols-[120px_1fr_auto] sm:items-center">
              <StatusBadge label={trade.type} tone={trade.type === "BUY" ? "green" : "red"} />
              <div>
                <p className="font-semibold text-white">{coin?.symbol ?? "Unknown"} · {numberFormat.format(trade.amount)} units</p>
                <p className="mt-1 text-xs text-slate-500">{formatDateTime(trade.executedAt)}</p>
              </div>
              <p className="font-mono text-sm text-cyan-100">{formatCurrency(trade.valueUsd, 2)} @ {formatCurrency(trade.price, 8)}</p>
            </div>
          );
        })}
      </div>
    </GlassCard>
  );
}
