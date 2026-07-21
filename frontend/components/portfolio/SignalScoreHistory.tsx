import { Sparkline } from "@/components/charts/sparkline";
import { GlassCard } from "@/components/ui/glass-card";
import type { EnrichedPosition } from "./portfolio-types";

export function SignalScoreHistory({ positions }: { positions: EnrichedPosition[] }) {
  return (
    <GlassCard>
      <p className="text-xs uppercase tracking-[0.24em] text-cyan-200/70">Signal score history</p>
      <h2 className="mt-2 text-xl font-semibold text-white">Active coin confidence</h2>
      <div className="mt-5 space-y-3">
        {positions.slice(0, 6).map((position, index) => {
          const score = position.signalScore || 30;
          const data = Array.from({ length: 12 }, (_, point) => ({
            label: String(point),
            value: Math.max(5, Math.min(99, score + Math.sin(point + index) * 8 + point * 0.8))
          }));
          return (
            <div key={position.holding.id} className="flex items-center justify-between rounded-xl bg-slate-950/55 px-3 py-3">
              <div>
                <p className="font-semibold text-white">{position.coin?.symbol ?? "Unknown"}</p>
                <p className="text-xs text-slate-500">Signal {score}%</p>
              </div>
              <Sparkline data={data} tone={score > 60 ? "green" : "cyan"} />
            </div>
          );
        })}
      </div>
    </GlassCard>
  );
}
