import { api } from "@/lib/api/client";
import { GlassCard } from "@/components/ui/glass-card";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatCompact, formatCurrency, formatPercent, shortAddress } from "@/lib/utils/format";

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
    <main className="space-y-6">
      <section className="rounded-3xl border border-fuchsia-300/20 bg-fuchsia-300/10 p-6 shadow-[0_0_40px_rgba(217,70,239,0.08)]">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-fuchsia-200">X narrative intelligence</p>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white md:text-4xl">Meme Narrative Scanner</h1>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-300">
              Samples public Solana meme-coin discussion, measures narrative and author diversity, then validates associated contracts with DEX Screener.
              Narrative data never bypasses the normal liquidity, rug, wallet, or paper-trading checks.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <StatusBadge label={status.configured ? "Bearer token configured" : "Token missing"} tone={status.configured ? "green" : "red"} />
            <StatusBadge label={status.enabled ? "Daily scanner enabled" : "Scanner disabled"} tone={status.enabled ? "green" : "amber"} />
            <StatusBadge label={`${status.postsPerScan} posts / scan`} tone="cyan" />
          </div>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <GlassCard>
          <p className="text-xs uppercase tracking-[0.18em] text-slate-500">Monthly X Spend</p>
          <p className="mt-2 text-2xl font-semibold text-white">{formatCurrency(status.usage.estimatedCostUsd, 2)}</p>
          <p className="mt-1 text-xs text-slate-400">Hard bot budget: {formatCurrency(status.usage.monthlyBudgetUsd, 2)}</p>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-800">
            <div className="h-full rounded-full bg-fuchsia-300" style={{ width: `${spendPercent}%` }} />
          </div>
        </GlassCard>
        <GlassCard>
          <p className="text-xs uppercase tracking-[0.18em] text-slate-500">Last Scan</p>
          <p className="mt-2 text-2xl font-semibold text-white">{status.latestScan?.status ?? "Not run"}</p>
          <p className="mt-1 text-xs text-slate-400">{status.latestScan ? new Date(status.latestScan.startedAt).toLocaleString() : "Waiting for first controlled scan"}</p>
        </GlassCard>
        <GlassCard>
          <p className="text-xs uppercase tracking-[0.18em] text-slate-500">Usage This Month</p>
          <p className="mt-2 text-2xl font-semibold text-white">{status.usage.postReads} posts</p>
          <p className="mt-1 text-xs text-slate-400">{status.usage.countRequests} inexpensive count checks</p>
        </GlassCard>
        <GlassCard>
          <p className="text-xs uppercase tracking-[0.18em] text-slate-500">Measured Profiles</p>
          <p className="mt-2 text-2xl font-semibold text-white">{status.measuredProfileCount}</p>
          <p className="mt-1 text-xs text-slate-400">Accuracy develops after 24-hour token outcomes.</p>
        </GlassCard>
      </section>

      <GlassCard className="overflow-hidden p-0">
        <div className="border-b border-cyan-300/10 p-4">
          <h2 className="text-lg font-semibold text-white">Current Narratives</h2>
          <p className="mt-1 text-sm text-slate-400">Ranked by unique authors, sampled mentions, engagement, X counts, and valid DEX candidates.</p>
        </div>
        <div className="divide-y divide-cyan-300/10">
          {narratives.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-400">No narrative scan has completed yet.</p>
          ) : narratives.map((narrative) => {
            const candidates = Array.isArray(narrative.candidateDataJson) ? narrative.candidateDataJson : [];
            return (
              <article key={narrative.id} className="p-5">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-semibold text-white">{narrative.displayName}</h3>
                      <StatusBadge label={narrative.category.replaceAll("_", " ")} tone="slate" />
                      <StatusBadge label={`Score ${narrative.score}`} tone={scoreTone(narrative.score)} />
                      {narrative.scamFlags.length ? <StatusBadge label={`${narrative.scamFlags.length} caution flags`} tone="amber" /> : null}
                    </div>
                    <p className="mt-2 text-sm text-slate-300">
                      {narrative.mentionCount} sampled mentions · {narrative.uniqueAuthorCount} authors · {formatCompact(narrative.engagementCount)} engagement
                      {narrative.recentPostCount !== null ? ` · ${formatCompact(narrative.recentPostCount)} recent-count matches` : ""}
                    </p>
                    <ul className="mt-3 space-y-1 text-xs text-slate-400">
                      {narrative.reasons.map((reason) => <li key={reason}>• {reason}</li>)}
                    </ul>
                  </div>
                  <div className="min-w-0 space-y-2 lg:w-[420px]">
                    {candidates.length === 0 ? (
                      <p className="rounded-xl border border-slate-300/10 bg-slate-950/60 p-3 text-xs text-slate-500">No matching Solana token passed DEX resolution.</p>
                    ) : candidates.slice(0, 3).map((candidate) => (
                      <div key={candidate.tokenAddress} className="rounded-xl border border-cyan-300/10 bg-slate-950/70 p-3">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <p className="font-semibold text-cyan-100">${candidate.symbol} <span className="font-normal text-slate-500">{candidate.name}</span></p>
                            <p className="mt-1 text-xs text-slate-500">{shortAddress(candidate.tokenAddress)}</p>
                          </div>
                          <StatusBadge label={candidate.passedBasicChecks ? "Basic checks pass" : "Caution"} tone={candidate.passedBasicChecks ? "green" : "amber"} />
                        </div>
                        <p className="mt-2 text-xs text-slate-400">
                          MC {formatCurrency(numberValue(candidate.marketCap))} · Liq {formatCurrency(numberValue(candidate.liquidityUsd))} · Vol 1h {formatCurrency(numberValue(candidate.volume1h))}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </GlassCard>

      <GlassCard className="overflow-hidden p-0">
        <div className="border-b border-cyan-300/10 p-4">
          <h2 className="text-lg font-semibold text-white">Profile Track Records</h2>
          <p className="mt-1 text-sm text-slate-400">Profiles become trustworthy only after their token mentions have measurable 24-hour outcomes.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-slate-950/70 text-xs uppercase tracking-[0.14em] text-slate-500">
              <tr>{["Author ID", "Measured Calls", "Wins", "Losses", "Accuracy", "Avg 24h", "Reputation"].map((header) => <th key={header} className="px-4 py-3">{header}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-cyan-300/10">
              {profiles.length === 0 ? (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-400">Profile performance begins appearing 24 hours after the first resolved token calls.</td></tr>
              ) : profiles.map((profile) => (
                <tr key={profile.id}>
                  <td className="px-4 py-3 font-mono text-xs text-slate-300">{shortAddress(profile.authorId)}</td>
                  <td className="px-4 py-3 text-white">{profile.measuredCallCount}</td>
                  <td className="px-4 py-3 text-emerald-200">{profile.winningCallCount}</td>
                  <td className="px-4 py-3 text-red-200">{profile.losingCallCount}</td>
                  <td className="px-4 py-3 text-cyan-200">{formatPercent(numberValue(profile.accuracyPercent))}</td>
                  <td className="px-4 py-3 text-slate-300">{formatPercent(numberValue(profile.averageReturn24h))}</td>
                  <td className="px-4 py-3"><StatusBadge label={`${profile.reputationScore}/100`} tone={scoreTone(profile.reputationScore)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </GlassCard>
    </main>
  );
}
