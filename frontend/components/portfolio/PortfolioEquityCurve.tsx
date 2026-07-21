import { TerminalLineChart } from "@/components/charts/terminal-line-chart";
import { GlassCard } from "@/components/ui/glass-card";
import type { ChartPoint } from "@shared/types";

export function PortfolioEquityCurve({ data }: { data: ChartPoint[] }) {
  return (
    <GlassCard className="relative overflow-hidden">
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-300/60 to-transparent" />
      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.24em] text-cyan-200/70">Portfolio equity curve</p>
          <h2 className="mt-2 text-xl font-semibold text-white">Performance trajectory</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          {["1H", "24H", "7D", "30D", "All"].map((range, index) => (
            <span key={range} className={index === 2 ? "rounded-full bg-cyan-300 px-3 py-1 text-xs font-bold text-slate-950" : "rounded-full border border-cyan-300/15 px-3 py-1 text-xs text-slate-400"}>
              {range}
            </span>
          ))}
        </div>
      </div>
      <TerminalLineChart data={data} />
    </GlassCard>
  );
}
