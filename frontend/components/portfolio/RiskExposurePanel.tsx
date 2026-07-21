import { GlassCard } from "@/components/ui/glass-card";
import type { EnrichedPosition } from "./portfolio-types";

const levels = ["Low", "Medium", "High", "Extreme"] as const;

export function RiskExposurePanel({ positions }: { positions: EnrichedPosition[] }) {
  const total = positions.reduce((sum, position) => sum + position.value, 0) || 1;
  const exposure = levels.map((level) => ({
    level,
    value: positions.filter((position) => position.riskLevel === level).reduce((sum, position) => sum + position.value, 0)
  }));

  return (
    <GlassCard>
      <p className="text-xs uppercase tracking-[0.24em] text-cyan-200/70">Risk exposure</p>
      <h2 className="mt-2 text-xl font-semibold text-white">Position risk bands</h2>
      <div className="mt-6 space-y-4">
        {exposure.map((item) => {
          const pct = (item.value / total) * 100;
          return (
            <div key={item.level}>
              <div className="mb-2 flex justify-between text-sm">
                <span className="text-slate-300">{item.level}</span>
                <span className="font-mono text-white">{pct.toFixed(1)}%</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-950">
                <div
                  className={item.level === "Extreme" ? "h-full bg-red-400" : item.level === "High" ? "h-full bg-amber-300" : item.level === "Medium" ? "h-full bg-cyan-300" : "h-full bg-emerald-300"}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </GlassCard>
  );
}
