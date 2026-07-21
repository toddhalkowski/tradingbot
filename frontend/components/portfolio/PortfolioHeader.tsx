import { Activity, Clock, ShieldAlert, TrendingDown, TrendingUp } from "lucide-react";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import type { buildPortfolioModel } from "./portfolio-types";

type PortfolioModel = ReturnType<typeof buildPortfolioModel>;

export function PortfolioHeader({ model }: { model: PortfolioModel }) {
  const modules = [
    { label: "Paper Equity", value: formatCurrency(model.totalValue), detail: "Cash + open marks", icon: Activity },
    { label: "Open P/L Mark", value: formatCurrency(model.todaysPnl, 2), detail: formatPercent(model.totalValue ? (model.todaysPnl / model.totalValue) * 100 : 0), icon: model.todaysPnl >= 0 ? TrendingUp : TrendingDown },
    { label: "Unrealized", value: formatCurrency(model.totalUnrealized, 2), detail: "Open paper positions", icon: TrendingUp },
    { label: "Realized", value: formatCurrency(model.totalRealized, 2), detail: "Closed paper trades", icon: Activity },
    { label: "Open Positions", value: String(model.openPositions), detail: model.mode, icon: ShieldAlert },
    { label: "Best Performer", value: model.best?.coin?.symbol ?? "N/A", detail: model.best ? formatPercent(model.best.unrealizedPercent) : "Waiting for data", icon: TrendingUp },
    { label: "Worst Performer", value: model.worst?.coin?.symbol ?? "N/A", detail: model.worst ? formatPercent(model.worst.unrealizedPercent) : "Waiting for data", icon: TrendingDown },
    { label: "Risk Level", value: model.riskLevel, detail: "Derived from paper exposure", icon: ShieldAlert }
  ];

  return (
    <section className="relative overflow-hidden rounded-3xl border border-cyan-300/15 bg-black/70 p-5 shadow-[0_0_80px_rgba(8,145,178,0.16)]">
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-300/70 to-transparent" />
      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge label={`${model.mode.replace("_", " ")} MODE`} tone="amber" />
            <StatusBadge label="NO TRADE EXECUTION" tone="slate" />
          </div>
          <h1 className="mt-4 text-3xl font-semibold tracking-tight text-white md:text-5xl">Portfolio command center</h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-400">
            Paper portfolio analytics, real DEX Screener signals, Telegram delivery metrics, and risk observations in one terminal view.
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-2xl border border-cyan-300/10 bg-slate-950/70 px-4 py-3 font-mono text-xs text-cyan-100">
          <Clock className="h-4 w-4" />
          Live data snapshot
        </div>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {modules.map((item) => (
          <div key={item.label} className="rounded-2xl border border-cyan-300/10 bg-slate-950/65 p-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{item.label}</p>
              <item.icon className="h-4 w-4 text-cyan-200" />
            </div>
            <p className="mt-3 font-mono text-xl font-semibold text-white">{item.value}</p>
            <p className="mt-1 text-xs text-slate-400">{item.detail}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
