import { GlassCard } from "@/components/ui/glass-card";
import { formatCurrency } from "@/lib/utils/format";
import type { buildPortfolioModel } from "./portfolio-types";

type PortfolioModel = ReturnType<typeof buildPortfolioModel>;

export function ProfitLossAnalytics({ model }: { model: PortfolioModel }) {
  const total = Math.abs(model.totalRealized) + Math.abs(model.totalUnrealized) || 1;
  const realizedPct = (Math.abs(model.totalRealized) / total) * 100;
  const unrealizedPct = (Math.abs(model.totalUnrealized) / total) * 100;
  const netPnl = model.totalRealized + model.totalUnrealized;

  return (
    <GlassCard className="relative overflow-hidden">
      <div className={netPnl >= 0 ? "absolute -right-10 -top-10 h-36 w-36 rounded-full bg-emerald-400/10 blur-3xl" : "absolute -right-10 -top-10 h-36 w-36 rounded-full bg-rose-400/10 blur-3xl"} />
      <p className="text-xs uppercase tracking-[0.24em] text-cyan-200/70">P/L analytics</p>
      <div className="mt-2 flex items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-white">Net performance</h2>
          <p className={netPnl >= 0 ? "mt-2 font-mono text-3xl font-semibold text-emerald-300" : "mt-2 font-mono text-3xl font-semibold text-rose-300"}>
            {formatCurrency(netPnl, 2)}
          </p>
        </div>
        <div className="relative h-20 w-20 rounded-full p-2" style={{ background: `conic-gradient(#22d3ee 0 ${realizedPct}%, #34d399 ${realizedPct}% 100%)` }}>
          <div className="grid h-full w-full place-items-center rounded-full bg-slate-950 font-mono text-xs text-white">
            {model.winRate.toFixed(0)}% WR
          </div>
        </div>
      </div>
      <div className="mt-6 space-y-3">
        <div>
          <div className="mb-1.5 flex justify-between text-xs"><span className="text-slate-400">Realized</span><span className="font-mono text-cyan-200">{formatCurrency(model.totalRealized, 2)}</span></div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-950"><div className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-cyan-200 shadow-[0_0_18px_rgba(34,211,238,0.5)]" style={{ width: `${realizedPct}%` }} /></div>
        </div>
        <div>
          <div className="mb-1.5 flex justify-between text-xs"><span className="text-slate-400">Unrealized</span><span className="font-mono text-emerald-200">{formatCurrency(model.totalUnrealized, 2)}</span></div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-950"><div className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-emerald-300 shadow-[0_0_18px_rgba(52,211,153,0.45)]" style={{ width: `${unrealizedPct}%` }} /></div>
        </div>
      </div>
      <p className="mt-4 text-xs leading-5 text-slate-500">Live paper-trading results. Real funds remain disconnected.</p>
    </GlassCard>
  );
}
