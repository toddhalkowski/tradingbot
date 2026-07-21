import { GlassCard } from "@/components/ui/glass-card";
import { StatusBadge } from "@/components/ui/status-badge";
import { api } from "@/lib/api/client";
import { shortAddress } from "@/lib/utils/format";

function statusTone(status: string) {
  if (status === "paper_entered") return "green" as const;
  if (status === "rejected") return "red" as const;
  if (status === "not_evaluated") return "amber" as const;
  return "cyan" as const;
}

function pretty(value: string) {
  return value.replaceAll("_", " ");
}

function mainReason(decision: Awaited<ReturnType<typeof api.tradeDecisionDebugger>>["decisions"][number]) {
  if (decision.rejectionReason) return decision.rejectionReason;
  if (decision.enteredPaperTrade) return "Passed checks and entered a paper trade.";
  return decision.nextConditionToImprove;
}

export default async function DecisionDebuggerPage() {
  const [debuggerData, paperStatus] = await Promise.all([
    api.tradeDecisionDebugger(),
    api.paperTradingStatus()
  ]);
  const decisions = debuggerData.decisions.slice(0, 25);

  return (
    <main className="space-y-5">
      <section className="rounded-3xl border border-cyan-300/10 bg-slate-950/70 p-6 shadow-glow">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-cyan-200/80">Decision debugger</p>
            <h1 className="mt-2 text-3xl font-semibold text-white">Recent bot decisions</h1>
            <p className="mt-2 text-sm text-slate-400">A simple view of what the bot bought, watched, or rejected—and the main reason why.</p>
          </div>
          <StatusBadge label="Paper trading only" tone="amber" />
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        <Summary label="Paper trades" value={debuggerData.summary.paperEntered} tone="green" />
        <Summary label="Qualified" value={debuggerData.summary.qualifiedNotEntered} tone="cyan" />
        <Summary label="Watching" value={debuggerData.summary.watching} tone="cyan" />
        <Summary label="Rejected" value={debuggerData.summary.rejected} tone="red" />
        <Summary label="Not checked" value={debuggerData.summary.notEvaluated} tone="amber" />
        <Summary
          label="Sample progress"
          value={`${paperStatus.readiness.completedTrades}/${paperStatus.readiness.targetCompletedTrades}`}
          tone="amber"
        />
      </section>

      <GlassCard className="p-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-semibold text-white">Paper-trade readiness</h2>
            <p className="mt-1 text-xs text-slate-400">{paperStatus.readiness.message}</p>
          </div>
          <span className="font-mono text-sm text-amber-200">{paperStatus.readiness.progressPercent}%</span>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-800">
          <div className="h-full rounded-full bg-amber-300" style={{ width: `${paperStatus.readiness.progressPercent}%` }} />
        </div>
      </GlassCard>

      <GlassCard className="overflow-hidden p-0">
        <div className="border-b border-cyan-300/10 px-5 py-4">
          <h2 className="font-semibold text-white">Latest decisions</h2>
          <p className="mt-1 text-xs text-slate-500">Showing the 25 most recent results.</p>
        </div>

        {decisions.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-400">No decisions yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-slate-950/60 text-xs uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Token</th>
                  <th className="px-4 py-3">Decision</th>
                  <th className="px-4 py-3">Score</th>
                  <th className="px-4 py-3">Main reason</th>
                  <th className="px-5 py-3 text-right">Market</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cyan-300/10">
                {decisions.map((decision) => (
                  <tr key={`${decision.type}-${decision.id}`} className="hover:bg-cyan-300/[0.03]">
                    <td className="px-5 py-4">
                      <p className="font-semibold text-white">${decision.token.symbol ?? "N/A"}</p>
                      <p className="mt-1 font-mono text-xs text-slate-500">{shortAddress(decision.token.tokenAddress)}</p>
                    </td>
                    <td className="px-4 py-4">
                      <StatusBadge label={pretty(decision.decisionStatus)} tone={statusTone(decision.decisionStatus)} />
                    </td>
                    <td className="px-4 py-4 font-mono text-white">{decision.buyScore === null ? "—" : decision.buyScore}</td>
                    <td className="max-w-xl px-4 py-4 text-slate-300">{mainReason(decision)}</td>
                    <td className="px-5 py-4 text-right">
                      {decision.token.dexScreenerUrl ? (
                        <a className="font-semibold text-cyan-200 hover:text-cyan-100" href={decision.token.dexScreenerUrl} target="_blank" rel="noreferrer">
                          View
                        </a>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </GlassCard>
    </main>
  );
}

function Summary({ label, value, tone }: { label: string; value: number | string; tone: "green" | "cyan" | "red" | "amber" }) {
  const color = tone === "green" ? "text-emerald-200" : tone === "red" ? "text-red-200" : tone === "amber" ? "text-amber-200" : "text-cyan-100";
  return (
    <GlassCard className="p-4">
      <p className="text-xs uppercase tracking-wider text-slate-500">{label}</p>
      <p className={`mt-2 text-2xl font-semibold ${color}`}>{value}</p>
    </GlassCard>
  );
}
