import { Activity, ShieldCheck } from "lucide-react";
import { StatusBadge } from "@/components/ui/status-badge";
import type { buildPortfolioModel } from "./portfolio-types";

type PortfolioModel = ReturnType<typeof buildPortfolioModel>;

export function PortfolioHeader({ model }: { model: PortfolioModel }) {
  return (
    <section className="flex flex-col gap-3 border-b border-emerald-300/10 pb-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <div className="flex items-center gap-2">
          <span className="live-dot h-1.5 w-1.5 rounded-full bg-emerald-400" />
          <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-emerald-300">Command center</p>
          <span className="font-mono text-[9px] uppercase tracking-wider text-slate-700">/ portfolio intelligence</span>
        </div>
        <h1 className="mt-1.5 text-2xl font-semibold tracking-[-0.03em] text-white">Trading Operations Overview</h1>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge label={`${model.mode.replaceAll("_", " ")} MODE`} tone="green" />
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/15 bg-emerald-300/[0.05] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-emerald-200">
          <ShieldCheck className="h-3 w-3" /> Risk guard active
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.06] bg-white/[0.025] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-400">
          <Activity className="h-3 w-3 text-emerald-300" /> Real-time
        </span>
      </div>
    </section>
  );
}
