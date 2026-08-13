import { Activity, BrainCircuit, Radio, ShieldCheck } from "lucide-react";
import type { Coin } from "@shared/types";
import type { buildPortfolioModel } from "./portfolio-types";

type PortfolioModel = ReturnType<typeof buildPortfolioModel>;

export function SystemPulseStrip({ model, coins }: { model: PortfolioModel; coins: Coin[] }) {
  const advancing = coins.filter((coin) => coin.change24h > 0).length;
  const sentiment = coins.length ? Math.round((advancing / coins.length) * 100) : 50;
  const sentimentLabel = sentiment >= 65 ? "Risk-on" : sentiment >= 45 ? "Balanced" : "Defensive";
  const riskCapacity = Math.max(0, Math.min(100, 100 - model.exposureScore));

  const systems = [
    { icon: Activity, label: "Market sentiment", value: `${sentiment} · ${sentimentLabel}`, bar: sentiment, tone: "from-cyan-500 to-blue-400", color: "text-cyan-200" },
    { icon: ShieldCheck, label: "Risk capacity", value: `${riskCapacity.toFixed(0)}% available`, bar: riskCapacity, tone: "from-emerald-500 to-cyan-400", color: "text-emerald-200" },
    { icon: BrainCircuit, label: "Learning sample", value: `${model.completedTrades} completed`, bar: Math.min(100, model.completedTrades), tone: "from-violet-500 to-blue-400", color: "text-violet-200" },
    { icon: Radio, label: "Signal network", value: `${coins.length} market nodes`, bar: Math.min(100, coins.length * 2), tone: "from-blue-500 to-cyan-400", color: "text-blue-200" }
  ];

  return (
    <section className="grid overflow-hidden rounded-2xl border border-white/[0.055] bg-white/[0.04] sm:grid-cols-2 xl:grid-cols-4">
      {systems.map((system) => (
        <div key={system.label} className="bg-[#050a0f]/95 p-4 transition hover:bg-white/[0.025]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <system.icon className={`h-3.5 w-3.5 ${system.color}`} />
              <p className="text-[9px] font-semibold uppercase tracking-[0.17em] text-slate-600">{system.label}</p>
            </div>
            <span className={`font-mono text-[10px] ${system.color}`}>{system.value}</span>
          </div>
          <div className="mt-3 h-1 overflow-hidden rounded-full bg-white/[0.04]">
            <div className={`h-full rounded-full bg-gradient-to-r ${system.tone} shadow-[0_0_12px_rgba(34,211,238,0.2)]`} style={{ width: `${system.bar}%` }} />
          </div>
        </div>
      ))}
    </section>
  );
}
