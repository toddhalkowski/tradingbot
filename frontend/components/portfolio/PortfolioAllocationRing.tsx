import { FuturisticDonutChart } from "@/components/charts/futuristic-donut-chart";
import { GlassCard } from "@/components/ui/glass-card";
import type { EnrichedPosition } from "./portfolio-types";

export function PortfolioAllocationRing({ positions }: { positions: EnrichedPosition[] }) {
  const data = positions.map((position) => ({
    label: position.coin?.symbol ?? "Unknown",
    value: position.value,
    pnlPercent: position.unrealizedPercent
  }));

  return (
    <GlassCard>
      <p className="text-xs uppercase tracking-[0.24em] text-cyan-200/70">Allocation</p>
      <h2 className="mt-2 text-xl font-semibold text-white">Meme coin exposure ring</h2>
      <div className="mt-5">
        <FuturisticDonutChart data={data} />
      </div>
    </GlassCard>
  );
}
