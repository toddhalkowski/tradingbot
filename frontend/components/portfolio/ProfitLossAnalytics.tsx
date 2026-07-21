import { GlassCard } from "@/components/ui/glass-card";
import { formatCurrency } from "@/lib/utils/format";
import type { buildPortfolioModel } from "./portfolio-types";

type PortfolioModel = ReturnType<typeof buildPortfolioModel>;

export function ProfitLossAnalytics({ model }: { model: PortfolioModel }) {
  const total = Math.abs(model.totalRealized) + Math.abs(model.totalUnrealized) || 1;
  const realizedPct = (Math.abs(model.totalRealized) / total) * 100;
  const unrealizedPct = (Math.abs(model.totalUnrealized) / total) * 100;

  return (
    <GlassCard>
      <p className="text-xs uppercase tracking-[0.24em] text-cyan-200/70">P/L analytics</p>
      <h2 className="mt-2 text-xl font-semibold text-white">Realized vs unrealized</h2>
      <div className="mt-6 overflow-hidden rounded-full border border-cyan-300/10 bg-slate-950">
        <div className="flex h-4">
          <div className="bg-cyan-300/80" style={{ width: `${realizedPct}%` }} />
          <div className="bg-emerald-300/80" style={{ width: `${unrealizedPct}%` }} />
        </div>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl bg-slate-950/60 p-4">
          <p className="text-xs text-slate-500">Realized</p>
          <p className="mt-2 font-mono text-lg text-white">{formatCurrency(model.totalRealized, 2)}</p>
        </div>
        <div className="rounded-2xl bg-slate-950/60 p-4">
          <p className="text-xs text-slate-500">Unrealized</p>
          <p className="mt-2 font-mono text-lg text-emerald-200">{formatCurrency(model.totalUnrealized, 2)}</p>
        </div>
      </div>
      <p className="mt-4 text-xs leading-5 text-slate-500">Paper portfolio values only. Real wallet balances require a future read-only wallet integration.</p>
    </GlassCard>
  );
}
