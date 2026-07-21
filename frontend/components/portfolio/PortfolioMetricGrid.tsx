import { Sparkline } from "@/components/charts/sparkline";
import { cn } from "@/lib/utils/cn";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import type { buildPortfolioModel } from "./portfolio-types";

type PortfolioModel = ReturnType<typeof buildPortfolioModel>;

function makeSpark(seed: number) {
  return Array.from({ length: 10 }, (_, index) => ({
    label: String(index),
    value: seed + Math.sin(index * 0.9) * seed * 0.05 + index * seed * 0.01
  }));
}

export function PortfolioMetricGrid({ model }: { model: PortfolioModel }) {
  const metrics = [
    { label: "Paper Equity", value: formatCurrency(model.totalValue), change: model.mode, tone: "cyan" as const, detail: "Cash + open marks" },
    { label: "Open P/L Mark", value: formatCurrency(model.todaysPnl, 2), change: formatPercent(model.totalValue ? (model.todaysPnl / model.totalValue) * 100 : 0), tone: model.todaysPnl >= 0 ? "green" as const : "red" as const, detail: "Unrealized now" },
    { label: "Realized P/L", value: formatCurrency(model.totalRealized, 2), change: "Closed", tone: "cyan" as const, detail: "Paper trades" },
    { label: "Unrealized P/L", value: formatCurrency(model.totalUnrealized, 2), change: formatPercent(model.totalValue ? (model.totalUnrealized / model.totalValue) * 100 : 0), tone: model.totalUnrealized >= 0 ? "green" as const : "red" as const, detail: "Open" },
    { label: "Win Rate", value: `${model.winRate.toFixed(0)}%`, change: "Paper", tone: "purple" as const, detail: "Open positions" },
    { label: "Average ROI", value: formatPercent(model.averageRoi), change: "Position avg", tone: model.averageRoi >= 0 ? "green" as const : "red" as const, detail: "Derived" },
    { label: "Exposure Score", value: `${model.exposureScore}/100`, change: model.riskLevel, tone: model.exposureScore > 70 ? "amber" as const : "cyan" as const, detail: "Risk weighted" },
    { label: "Cash Available", value: formatCurrency(model.cashAvailable), change: "Paper cash", tone: "amber" as const, detail: "Simulated balance" },
    { label: "Meme Allocation", value: `${model.memeAllocation.toFixed(0)}%`, change: model.mode, tone: "cyan" as const, detail: "Paper mode" },
    { label: "Highest Conviction", value: model.highestConviction?.coin?.symbol ?? "N/A", change: `${model.highestConviction?.signalScore ?? 0}% signal`, tone: "green" as const, detail: "From coin data" }
  ];

  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      {metrics.map((metric, index) => (
        <div key={metric.label} className="rounded-2xl border border-cyan-300/10 bg-slate-950/60 p-4 transition hover:border-cyan-300/25 hover:bg-slate-950/80">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-[0.18em] text-slate-500">{metric.label}</p>
              <p className="mt-2 font-mono text-lg font-semibold text-white">{metric.value}</p>
            </div>
            <Sparkline data={makeSpark(Math.max(10, model.totalValue / (index + 8)))} tone={metric.tone} />
          </div>
          <div className="mt-3 flex items-center justify-between">
            <span className={cn("font-mono text-xs", metric.tone === "green" && "text-emerald-300", metric.tone === "red" && "text-red-300", metric.tone === "amber" && "text-amber-300", metric.tone === "cyan" && "text-cyan-200", metric.tone === "purple" && "text-purple-300")}>{metric.change}</span>
            <span className="text-xs text-slate-500">{metric.detail}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
