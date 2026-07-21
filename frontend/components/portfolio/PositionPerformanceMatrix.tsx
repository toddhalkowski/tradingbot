import { HeatmapGrid } from "@/components/charts/heatmap-grid";
import { GlassCard } from "@/components/ui/glass-card";
import { formatPercent } from "@/lib/utils/format";
import type { EnrichedPosition } from "./portfolio-types";

export function PositionPerformanceMatrix({ positions }: { positions: EnrichedPosition[] }) {
  return (
    <GlassCard>
      <p className="text-xs uppercase tracking-[0.24em] text-cyan-200/70">Position matrix</p>
      <h2 className="mt-2 text-xl font-semibold text-white">Signal and P/L heatmap</h2>
      <div className="mt-5">
        <HeatmapGrid
          items={positions.map((position) => ({
            label: position.coin?.symbol ?? "Unknown",
            value: formatPercent(position.unrealizedPercent),
            detail: `${position.allocationPercent.toFixed(1)}% allocation · ${position.signalScore}% signal`,
            intensity: position.riskLevel === "Extreme" ? "extreme" : position.riskLevel === "High" ? "high" : position.unrealizedPercent >= 0 ? "low" : "medium"
          }))}
        />
      </div>
    </GlassCard>
  );
}
