import { Brain } from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import type { buildPortfolioModel } from "./portfolio-types";

type PortfolioModel = ReturnType<typeof buildPortfolioModel>;

export function AIPortfolioReadout({ model }: { model: PortfolioModel }) {
  const positive = model.positions.filter((position) => position.unrealizedPercent > 0).length;
  const highRisk = model.positions.filter((position) => position.riskLevel === "High" || position.riskLevel === "Extreme").length;
  const concentration = model.positions[0]?.allocationPercent ?? 0;

  const observations = [
    `${model.memeAllocation.toFixed(0)}% of paper capital is allocated to meme coin positions.`,
    `${positive} active paper positions have positive unrealized P/L.`,
    highRisk > 0 ? `${highRisk} positions are marked high or extreme risk.` : "No extreme risk positions detected in the current paper set.",
    concentration > 40 ? "Top position concentration is elevated." : "Top position concentration is currently moderate.",
    "Real wallet balances are not connected yet."
  ];

  const actions = [
    "Monitor liquidity decay before adding exposure.",
    "Watch concentrated positions during high-volatility windows.",
    "Use live alerts as signals, not trade instructions.",
    "Consider reducing concentration risk if one token dominates the paper portfolio."
  ];

  return (
    <GlassCard className="border-purple-300/20 bg-purple-500/5">
      <div className="flex items-center gap-2">
        <Brain className="h-5 w-5 text-purple-200" />
        <p className="text-xs uppercase tracking-[0.24em] text-purple-200/80">AI portfolio readout</p>
      </div>
      <h2 className="mt-3 text-xl font-semibold text-white">Current stance: {model.exposureScore > 70 ? "Aggressive meme coin exposure" : "Measured watchlist exposure"}</h2>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <div>
          <p className="text-sm font-semibold text-cyan-100">Observations</p>
          <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-300">
            {observations.map((item) => <li key={item}>• {item}</li>)}
          </ul>
        </div>
        <div>
          <p className="text-sm font-semibold text-cyan-100">Suggested monitoring</p>
          <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-300">
            {actions.map((item) => <li key={item}>• {item}</li>)}
          </ul>
        </div>
      </div>
      <p className="mt-5 rounded-xl border border-amber-300/20 bg-amber-400/10 p-3 text-xs leading-5 text-amber-100">
        Signals are informational only. This panel does not provide financial advice or execute trades.
      </p>
    </GlassCard>
  );
}
