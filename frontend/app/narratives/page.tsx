import { api } from "@/lib/api/client";
import { GlassCard } from "@/components/ui/glass-card";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatCompact, formatCurrency, formatPercent, shortAddress } from "@/lib/utils/format";
import { Activity, AtSign, Gauge, Radio, ShieldCheck, Users, Zap } from "lucide-react";
import { SystemAwareEmpty } from "@/components/system/system-aware-empty";

function numberValue(value: number | string | null | undefined) {
  if (value === null || value === undefined) return 0;
  return Number(value);
}

function scoreTone(score: number) {
  if (score >= 70) return "green" as const;
  if (score >= 45) return "cyan" as const;
  if (score >= 25) return "amber" as const;
  return "slate" as const;
}

export default async function NarrativesPage() {
  const [status, narratives, profiles] = await Promise.all([
    api.xNarrativeStatus(),
    api.xNarratives(),
    api.xProfiles()
  ]);
  const spendPercent = status.usage.monthlyBudgetUsd
    ? Math.min(100, (status.usage.estimatedCostUsd / status.usage.monthlyBudgetUsd) * 100)
    : 0;

  return (
    <main className="space-y-4">
      <section className="relative overflow-hidden rounded-2xl border border-cyan-300/15 bg-[#070b12]/90 px-5 py-4 shadow-[0_0_35px_rgba(34,211,238,0.05)]">
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(34,211,238,0.04)_1px,transparent_1px),linear-gradient(rgba(34,211,238,0.03)_1px,transparent_1px)] bg-[size:32px_32px]" />
        <div className="relative flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.24em] text-cyan-300">
              <Radio className="h-3.5 w-3.5" /> X intelligence / live radar
            </div>
            <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-white">Narrative Radar</h1>
            <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-400">
              Exact-token social momentum, author quality and coordinated-promotion risk. X remains supporting evidence only.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge label={status.enabled ? "Scanner online" : "Scanner offline"} tone={status.enabled ? "green" : "amber"} />
            <span className="rounded-lg border border-white/10 bg-black/30 px-3 py-1.5 text-[11px] text-slate-400">
              {status.postsPerScan} posts / scan
            </span>
            <span className="rounded-lg border border-white/10 bg-black/30 px-3 py-1.5 text-[11px] text-slate-400">
              {status.latestScan ? new Date(status.latestScan.startedAt).toLocaleString() : "Awaiting scan"}
            </span>
          </div>
        </div>
      </section>

      <section className="grid overflow-hidden rounded-2xl border border-white/[0.08] bg-[#080c13] sm:grid-cols-2 xl:grid-cols-4">
        <div className="border-b border-white/[0.07] p-4 sm:border-r xl:border-b-0">
          <div className="flex items-center justify-between">
            <p className="text-[10px] uppercase tracking-[0.18em] text-slate-500">Monthly spend</p>
            <Gauge className="h-3.5 w-3.5 text-fuchsia-300" />
          </div>
          <div className="mt-1 flex items-end justify-between gap-3">
            <p className="text-xl font-semibold text-white">{formatCurrency(status.usage.estimatedCostUsd, 2)}</p>
            <p className="text-[10px] text-slate-500">of {formatCurrency(status.usage.monthlyBudgetUsd, 2)}</p>
          </div>
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-fuchsia-400" style={{ width: `${spendPercent}%` }} /></div>
        </div>
        {[
          { label: "Scan state", value: status.latestScan?.status ?? "NOT RUN", sub: status.configured ? "API configured" : "Token missing", icon: Activity },
          { label: "Monthly usage", value: `${status.usage.postReads} posts`, sub: `${status.usage.countRequests} count checks`, icon: Zap },
          { label: "Measured profiles", value: status.measuredProfileCount, sub: "24h outcomes tracked", icon: Users }
        ].map((metric, index) => (
          <div key={metric.label} className={`p-4 ${index < 2 ? "border-b sm:border-b-0 sm:border-r" : ""} border-white/[0.07]`}>
            <div className="flex items-center justify-between">
              <p className="text-[10px] uppercase tracking-[0.18em] text-slate-500">{metric.label}</p>
              <metric.icon className="h-3.5 w-3.5 text-cyan-300" />
            </div>
            <p className="mt-1 text-xl font-semibold text-white">{metric.value}</p>
            <p className="mt-0.5 text-[10px] text-slate-500">{metric.sub}</p>
          </div>
        ))}
      </section>

      <GlassCard className="overflow-hidden p-0">
        <div className="flex items-center justify-between border-b border-cyan-300/10 px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-white">Active narrative signals</h2>
            <p className="mt-0.5 text-[11px] text-slate-500">Compact ranking by confidence, reach and exact-token association.</p>
          </div>
          <span className="font-mono text-xs text-cyan-300">{narratives.length.toString().padStart(2, "0")} TRACKED</span>
        </div>
        <div className="grid gap-px bg-white/[0.06] xl:grid-cols-2">
          {narratives.length === 0 ? (
            <SystemAwareEmpty kind="narrative" className="col-span-full bg-[#080c13]" />
          ) : narratives.map((narrative) => {
            const candidates = Array.isArray(narrative.candidateDataJson) ? narrative.candidateDataJson : [];
            const candidate = candidates[0];
            return (
              <article key={narrative.id} className="group bg-[#080c13] p-4 transition-colors hover:bg-cyan-300/[0.025]">
                <div className="flex items-start gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-cyan-300/15 bg-cyan-300/[0.05] font-mono text-sm font-bold text-cyan-200">
                    {narrative.score}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="mr-1 truncate text-sm font-semibold text-white">{narrative.displayName}</h3>
                      <StatusBadge label={narrative.category.replaceAll("_", " ")} tone="slate" />
                      {narrative.scamFlags.length ? <StatusBadge label={`${narrative.scamFlags.length} flags`} tone="amber" /> : <StatusBadge label="clean" tone="green" />}
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-2 text-[10px]">
                      <div><p className="text-slate-600">MENTIONS</p><p className="mt-0.5 font-mono text-slate-300">{narrative.mentionCount}</p></div>
                      <div><p className="text-slate-600">AUTHORS</p><p className="mt-0.5 font-mono text-slate-300">{narrative.uniqueAuthorCount}</p></div>
                      <div><p className="text-slate-600">ENGAGEMENT</p><p className="mt-0.5 font-mono text-slate-300">{formatCompact(narrative.engagementCount)}</p></div>
                    </div>
                  </div>
                </div>
                <div className="mt-3 border-t border-white/[0.06] pt-3">
                  {candidate ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex min-w-0 items-center gap-2">
                        <ShieldCheck className={`h-3.5 w-3.5 ${candidate.passedBasicChecks ? "text-emerald-300" : "text-amber-300"}`} />
                        <span className="font-semibold text-cyan-100">${candidate.symbol}</span>
                        <span className="truncate text-slate-600">{shortAddress(candidate.tokenAddress)}</span>
                      </div>
                      <span className="text-slate-500">MC {formatCurrency(numberValue(candidate.marketCap))} · LIQ {formatCurrency(numberValue(candidate.liquidityUsd))}</span>
                    </div>
                  ) : (
                    <p className="flex items-center gap-2 text-[11px] text-slate-600"><AtSign className="h-3.5 w-3.5" /> Context signal — no exact contract association</p>
                  )}
                  <p className="mt-2 line-clamp-1 text-[10px] leading-4 text-slate-500">{narrative.reasons[0]}</p>
                </div>
              </article>
            );
          })}
        </div>
      </GlassCard>

      <GlassCard className="overflow-hidden p-0">
        <div className="border-b border-cyan-300/10 px-4 py-3">
          <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-white">Profile reputation ledger</h2>
          <p className="mt-0.5 text-[11px] text-slate-500">Bayesian credibility remains neutral until profiles build measurable 24-hour history.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-slate-950/70 text-xs uppercase tracking-[0.14em] text-slate-500">
              <tr>{["Author ID", "Measured Calls", "Wins", "Losses", "Accuracy", "Avg 24h", "Reputation"].map((header) => <th key={header} className="px-4 py-2.5">{header}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-cyan-300/10">
              {profiles.length === 0 ? (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-400">Profile performance begins appearing 24 hours after the first resolved token calls.</td></tr>
              ) : profiles.map((profile) => (
                <tr key={profile.id}>
                  <td className="px-4 py-2.5 font-mono text-xs text-slate-300">{shortAddress(profile.authorId)}</td>
                  <td className="px-4 py-2.5 text-white">{profile.measuredCallCount}</td>
                  <td className="px-4 py-2.5 text-emerald-200">{profile.winningCallCount}</td>
                  <td className="px-4 py-2.5 text-red-200">{profile.losingCallCount}</td>
                  <td className="px-4 py-2.5 text-cyan-200">{formatPercent(numberValue(profile.accuracyPercent))}</td>
                  <td className="px-4 py-2.5 text-slate-300">{formatPercent(numberValue(profile.averageReturn24h))}</td>
                  <td className="px-4 py-2.5"><StatusBadge label={`${profile.reputationScore}/100`} tone={scoreTone(profile.reputationScore)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </GlassCard>
    </main>
  );
}
