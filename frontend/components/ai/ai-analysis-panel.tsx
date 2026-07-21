import type { AiDecision } from "@shared/types";
import { ConfidenceMeter } from "@/components/ui/confidence-meter";
import { GlassCard } from "@/components/ui/glass-card";
import { RecommendationBadge, RiskBadge } from "@/components/ui/status-badge";

export function AIAnalysisPanel({ decision }: { decision?: AiDecision }) {
  if (!decision) {
    return (
      <GlassCard>
        <p className="text-sm font-semibold text-white">AI mock analysis unavailable</p>
        <p className="mt-2 text-sm text-slate-400">No mock decision exists for this item yet.</p>
      </GlassCard>
    );
  }

  const rows = [
    ["Liquidity", decision.liquidityScore],
    ["Wallet Activity", decision.walletActivityScore],
    ["Volume", decision.volumeScore],
    ["Holder Growth", decision.holderGrowthScore]
  ] as const;

  return (
    <GlassCard>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm uppercase tracking-[0.24em] text-cyan-200/70">AI-style reasoning</p>
          <h2 className="mt-2 text-xl font-semibold text-white">Mock recommendation panel</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <RecommendationBadge recommendation={decision.recommendation} />
          <RiskBadge risk={decision.riskLevel} />
        </div>
      </div>
      <div className="mt-5">
        <ConfidenceMeter value={decision.confidenceScore} />
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label} className="rounded-xl border border-cyan-300/10 bg-slate-900/70 p-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-400">{label}</span>
              <span className="font-semibold text-cyan-100">{value}%</span>
            </div>
          </div>
        ))}
      </div>
      <p className="mt-5 text-sm leading-6 text-slate-300">{decision.explanation}</p>
      <p className="mt-4 rounded-xl border border-amber-300/20 bg-amber-400/10 p-3 text-xs leading-5 text-amber-100">
        Phase 1 uses mocked AI output only. This is not financial advice and cannot execute trades.
      </p>
    </GlassCard>
  );
}
