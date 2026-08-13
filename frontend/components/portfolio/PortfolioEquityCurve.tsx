import { TerminalLineChart } from "@/components/charts/terminal-line-chart";
import { GlassCard } from "@/components/ui/glass-card";
import type { ChartPoint, Coin, Trade } from "@shared/types";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import { ArrowDownRight, ArrowUpRight, Gauge } from "lucide-react";

function buildTradeMarkers(data: ChartPoint[], trades: Trade[], coins: Coin[]) {
  if (data.length < 2 || !trades.length) return [];
  const chronological = [...trades].sort((a, b) => new Date(a.executedAt).getTime() - new Date(b.executedAt).getTime());
  const firstTime = new Date(chronological[0].executedAt).getTime();
  const lastTime = new Date(chronological.at(-1)!.executedAt).getTime();
  const basis = new Map<string, { quantity: number; cost: number; sells: number }>();

  return chronological.map((trade) => {
    const ratio = lastTime === firstTime ? 1 : (new Date(trade.executedAt).getTime() - firstTime) / (lastTime - firstTime);
    const point = data[Math.min(data.length - 1, Math.max(1, Math.round(ratio * (data.length - 1))))];
    const position = basis.get(trade.coinId) ?? { quantity: 0, cost: 0, sells: 0 };
    let returnPercent = 0;
    let kind: "BUY" | "TP1" | "PARTIAL" | "EXIT" = "BUY";
    let reason = "Verified paper entry";
    if (trade.type === "BUY") {
      position.quantity += trade.amount;
      position.cost += trade.valueUsd;
    } else {
      const averageCost = position.quantity > 0 ? position.cost / position.quantity : trade.price;
      returnPercent = averageCost > 0 ? ((trade.price - averageCost) / averageCost) * 100 : 0;
      const remaining = Math.max(0, position.quantity - trade.amount);
      position.sells += 1;
      kind = remaining > Math.max(0.000001, position.quantity * 0.03) ? (position.sells === 1 ? "TP1" : "PARTIAL") : "EXIT";
      reason = kind === "TP1" ? "First profit protection" : kind === "PARTIAL" ? "Partial position reduction" : "Final position exit";
      const soldRatio = position.quantity > 0 ? Math.min(1, trade.amount / position.quantity) : 1;
      position.quantity = remaining;
      position.cost = Math.max(0, position.cost * (1 - soldRatio));
    }
    basis.set(trade.coinId, position);
    const coin = coins.find((item) => item.id === trade.coinId || item.contractAddress === trade.coinId);
    return {
      label: point.label,
      value: point.value,
      kind,
      tooltip: `${coin?.symbol ?? "TOKEN"} · ${kind}\n${formatCurrency(trade.valueUsd, 2)} at ${formatCurrency(trade.price, 8)}\n${trade.type === "SELL" ? `${formatPercent(returnPercent)} · ` : ""}${reason}`
    };
  }).slice(-24);
}

export function PortfolioEquityCurve({ data, trades, coins }: { data: ChartPoint[]; trades: Trade[]; coins: Coin[] }) {
  const first = data[0]?.value ?? 0;
  const current = data.at(-1)?.value ?? first;
  const change = current - first;
  const changePercent = first ? (change / first) * 100 : 0;
  const high = data.length ? Math.max(...data.map((point) => point.value)) : current;
  const low = data.length ? Math.min(...data.map((point) => point.value)) : current;
  let peak = first;
  let maxDrawdown = 0;
  for (const point of data) {
    peak = Math.max(peak, point.value);
    maxDrawdown = Math.min(maxDrawdown, peak ? ((point.value - peak) / peak) * 100 : 0);
  }
  const markers = buildTradeMarkers(data, trades, coins);

  return (
    <GlassCard className="relative overflow-hidden rounded-lg border-emerald-300/10 bg-[radial-gradient(circle_at_75%_10%,rgba(0,240,122,0.055),transparent_35%),linear-gradient(135deg,rgba(5,11,16,0.99),rgba(1,4,7,0.98))] p-0">
      <div className="absolute -right-20 -top-24 h-64 w-64 rounded-full bg-emerald-400/[0.06] blur-3xl" />
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-300/60 to-transparent" />
      <div className="relative flex flex-col gap-3 border-b border-white/[0.05] px-5 py-4 md:flex-row md:items-start md:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-slate-400">Portfolio equity curve <span className="ml-2 text-[9px] text-emerald-300">● REAL-TIME</span></p>
          <div className="mt-2 flex flex-wrap items-end gap-3">
            <h2 className="font-mono text-3xl font-semibold text-white">{formatCurrency(current, 2)}</h2>
            <span className={change >= 0 ? "mb-1 font-mono text-sm text-emerald-300" : "mb-1 font-mono text-sm text-rose-400"}>
              {change >= 0 ? "+" : ""}{formatCurrency(change, 2)} · {formatPercent(changePercent)}
            </span>
          </div>
        </div>
        <div className="flex overflow-hidden rounded-md border border-white/[0.055] bg-black/30">
          {["1H", "24H", "7D", "30D", "ALL"].map((range) => (
            <span key={range} className={range === "24H" ? "relative px-4 py-2 font-mono text-[10px] font-semibold text-emerald-300 after:absolute after:inset-x-2 after:bottom-0 after:h-px after:bg-emerald-300" : "px-4 py-2 font-mono text-[10px] text-slate-600"}>
              {range}
            </span>
          ))}
        </div>
      </div>
      <div className="relative px-3 pt-2">
        <TerminalLineChart data={data} baseline={first} markers={markers} />
      </div>
      <div className="relative grid gap-px border-t border-white/[0.05] bg-white/[0.05] md:grid-cols-3">
        {[
          { label: "Equity high (24h)", value: formatCurrency(high, 2), icon: ArrowUpRight, tone: "text-emerald-300", glow: "bg-emerald-400/[0.08]" },
          { label: "Equity low (24h)", value: formatCurrency(low, 2), icon: ArrowDownRight, tone: "text-rose-400", glow: "bg-rose-400/[0.08]" },
          { label: "Max drawdown", value: formatPercent(maxDrawdown), icon: Gauge, tone: "text-violet-300", glow: "bg-violet-400/[0.08]" }
        ].map((metric) => (
          <div key={metric.label} className="flex items-center gap-3 bg-[#03080c] px-5 py-4">
            <span className={`grid h-9 w-9 place-items-center rounded-md ${metric.glow} ${metric.tone}`}>
              <metric.icon className="h-4 w-4" />
            </span>
            <div>
              <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-600">{metric.label}</p>
              <p className="mt-1 font-mono text-sm font-semibold text-slate-100">{metric.value}</p>
            </div>
          </div>
        ))}
      </div>
    </GlassCard>
  );
}
