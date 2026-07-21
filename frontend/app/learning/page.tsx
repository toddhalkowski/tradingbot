import { api } from "@/lib/api/client";
import { GlassCard } from "@/components/ui/glass-card";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatPercent, shortAddress } from "@/lib/utils/format";

function numberValue(value: unknown) {
  if (typeof value === "number") return value;
  if (typeof value === "string") return Number(value);
  return null;
}

function prettyValue(value: unknown) {
  const n = numberValue(value);
  if (n !== null && Number.isFinite(n)) return n.toLocaleString("en-US");
  if (typeof value === "boolean") return value ? "true" : "false";
  if (value === null || value === undefined) return "N/A";
  return String(value);
}

function toneForStatus(status: string) {
  if (["ACTIVE", "APPROVED", "APPLIED"].includes(status)) return "green" as const;
  if (["SHADOW_TESTING", "READY_FOR_REVIEW", "DRAFT"].includes(status)) return "amber" as const;
  if (["REJECTED", "ROLLED_BACK"].includes(status)) return "red" as const;
  return "slate" as const;
}

export default async function LearningPage() {
  const [status, performance, outcomes, features, wallets, suggestions, configs] = await Promise.all([
    api.learningStatus(),
    api.learningPerformance(),
    api.learningOutcomes(),
    api.learningFeaturePerformance(),
    api.learningWalletPerformance(),
    api.learningSuggestions(),
    api.learningConfigs()
  ]);
  const allTime = performance.find((metric) => metric.windowName === "all_time") ?? performance[0];

  return (
    <main className="space-y-6">
      <section className="rounded-3xl border border-violet-300/20 bg-violet-300/10 p-6 shadow-[0_0_40px_rgba(139,92,246,0.08)]">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-violet-200">Paper trading intelligence</p>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white md:text-4xl">Learning Engine</h1>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-300">
              Learns from closed paper trades, labels outcomes, scores trade quality, and suggests safer strategy changes for manual review.
              It does not execute real trades, enable private keys, or apply config changes automatically.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <StatusBadge label={status.enabled ? "Learning enabled" : "Learning disabled"} tone={status.enabled ? "green" : "amber"} />
            <StatusBadge label="Paper-only" tone="green" />
            <StatusBadge label={status.manualApprovalRequired ? "Manual approval" : "Auto review"} tone="amber" />
          </div>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {[
          ["Analyzed Trades", status.totalAnalyzedPaperTrades],
          ["Unanalyzed Closed", status.unanalyzedCompletedTrades],
          ["Win Rate", allTime ? formatPercent(allTime.winRate) : "N/A"],
          ["2x Hit Rate", allTime ? formatPercent(allTime.hit2xRate) : "N/A"],
          ["Stop Loss Rate", allTime ? formatPercent(allTime.stopLossRate) : "N/A"],
          ["Avg Return", allTime ? formatPercent(allTime.averageReturnPercent) : "N/A"],
          ["Avg Drawdown", allTime ? formatPercent(allTime.averageMaxDrawdownPercent) : "N/A"],
          ["Pending Suggestions", status.pendingSuggestions]
        ].map(([label, value]) => (
          <GlassCard key={label} className="p-4">
            <p className="text-xs uppercase tracking-[0.18em] text-slate-500">{label}</p>
            <p className="mt-2 text-2xl font-semibold text-white">{String(value)}</p>
          </GlassCard>
        ))}
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <GlassCard className="overflow-hidden p-0">
          <div className="border-b border-cyan-300/10 p-4">
            <h2 className="text-lg font-semibold text-white">Strategy Suggestions</h2>
            <p className="mt-1 text-sm text-slate-400">Stored suggestions only. No source code rewrite and no auto-promotion.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="bg-slate-950/70 text-xs uppercase tracking-[0.14em] text-slate-500">
                <tr>
                  {["Parameter", "Current", "Suggested", "Confidence", "Sample", "Risk", "Status"].map((header) => (
                    <th key={header} className="px-4 py-3">{header}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-cyan-300/10">
                {suggestions.length === 0 ? (
                  <tr><td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-400">No suggestions yet. The engine needs completed paper trades before it recommends changes.</td></tr>
                ) : suggestions.map((suggestion) => (
                  <tr key={suggestion.id}>
                    <td className="px-4 py-3 font-semibold text-white">{suggestion.parameterName}</td>
                    <td className="px-4 py-3 text-slate-300">{prettyValue(suggestion.currentValue)}</td>
                    <td className="px-4 py-3 text-slate-300">{prettyValue(suggestion.suggestedValue)}</td>
                    <td className="px-4 py-3 text-cyan-200">{suggestion.confidenceScore}%</td>
                    <td className="px-4 py-3 text-slate-300">{suggestion.sampleSize}</td>
                    <td className="px-4 py-3"><StatusBadge label={suggestion.riskLevel} tone={suggestion.riskLevel === "low" ? "green" : "amber"} /></td>
                    <td className="px-4 py-3"><StatusBadge label={suggestion.status.replaceAll("_", " ")} tone={toneForStatus(suggestion.status)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </GlassCard>

        <GlassCard className="overflow-hidden p-0">
          <div className="border-b border-cyan-300/10 p-4">
            <h2 className="text-lg font-semibold text-white">Config Versions</h2>
            <p className="mt-1 text-sm text-slate-400">Versioned paper-strategy configs preserve historical comparisons.</p>
          </div>
          <div className="divide-y divide-cyan-300/10">
            {configs.length === 0 ? (
              <p className="p-6 text-center text-sm text-slate-400">No config versions recorded yet.</p>
            ) : configs.map((config) => (
              <div key={config.id} className="flex items-center justify-between gap-4 p-4">
                <div>
                  <p className="font-semibold text-white">v{config.version} · {config.name}</p>
                  <p className="mt-1 text-xs text-slate-500">{config.source} · activated {config.activatedAt ?? "not active"}</p>
                </div>
                <StatusBadge label={config.status} tone={toneForStatus(config.status)} />
              </div>
            ))}
          </div>
        </GlassCard>
      </div>

      <GlassCard className="overflow-hidden p-0">
        <div className="border-b border-cyan-300/10 p-4">
          <h2 className="text-lg font-semibold text-white">Feature Performance</h2>
          <p className="mt-1 text-sm text-slate-400">Which entry features are helping or hurting paper trades.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="bg-slate-950/70 text-xs uppercase tracking-[0.14em] text-slate-500">
              <tr>
                {["Feature", "Bucket", "Trades", "Win Rate", "Avg Return", "Stop Rate", "False Positive", "Contribution"].map((header) => (
                  <th key={header} className="px-4 py-3">{header}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-cyan-300/10">
              {features.length === 0 ? (
                <tr><td colSpan={8} className="px-4 py-8 text-center text-sm text-slate-400">Feature performance appears after completed paper trades are analyzed.</td></tr>
              ) : features.slice(0, 30).map((feature) => (
                <tr key={feature.id}>
                  <td className="px-4 py-3 font-semibold text-white">{feature.featureName.replaceAll("_", " ")}</td>
                  <td className="px-4 py-3 text-slate-300">{feature.featureBucket}</td>
                  <td className="px-4 py-3 text-slate-300">{feature.tradeCount}</td>
                  <td className="px-4 py-3 text-slate-300">{formatPercent(feature.winRate)}</td>
                  <td className="px-4 py-3 text-slate-300">{formatPercent(feature.averageReturnPercent)}</td>
                  <td className="px-4 py-3 text-slate-300">{formatPercent(feature.stopLossRate)}</td>
                  <td className="px-4 py-3 text-slate-300">{formatPercent(feature.falsePositiveRate)}</td>
                  <td className="px-4 py-3 text-cyan-200">{feature.contributionScore.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </GlassCard>

      <div className="grid gap-6 xl:grid-cols-2">
        <GlassCard className="overflow-hidden p-0">
          <div className="border-b border-cyan-300/10 p-4">
            <h2 className="text-lg font-semibold text-white">Smart Wallet Reliability</h2>
          </div>
          <div className="divide-y divide-cyan-300/10">
            {wallets.length === 0 ? (
              <p className="p-6 text-center text-sm text-slate-400">Wallet reliability updates after tracked wallets influence completed paper trades.</p>
            ) : wallets.slice(0, 12).map((wallet) => (
              <div key={wallet.id} className="grid grid-cols-2 gap-3 p-4 text-sm md:grid-cols-5">
                <p className="font-mono text-cyan-100">{shortAddress(wallet.walletAddress)}</p>
                <p className="text-slate-300">Signals {wallet.signalsContributed}</p>
                <p className="text-slate-300">Win {formatPercent(wallet.winRate)}</p>
                <p className="text-slate-300">Avg {formatPercent(wallet.averageReturnPercent)}</p>
                <p className="text-emerald-200">Reliability {wallet.reliabilityScore.toFixed(1)}</p>
              </div>
            ))}
          </div>
        </GlassCard>

        <GlassCard className="overflow-hidden p-0">
          <div className="border-b border-cyan-300/10 p-4">
            <h2 className="text-lg font-semibold text-white">Recent Trade Outcomes</h2>
          </div>
          <div className="divide-y divide-cyan-300/10">
            {outcomes.length === 0 ? (
              <p className="p-6 text-center text-sm text-slate-400">No analyzed closed paper trades yet.</p>
            ) : outcomes.slice(0, 12).map((outcome) => (
              <div key={outcome.id} className="grid grid-cols-2 gap-3 p-4 text-sm md:grid-cols-5">
                <p className="font-mono text-cyan-100">{shortAddress(outcome.tokenAddress)}</p>
                <p><StatusBadge label={outcome.outcomeLabel.replaceAll("_", " ")} tone={outcome.finalReturnPercent > 0 ? "green" : "red"} /></p>
                <p className={outcome.finalReturnPercent >= 0 ? "text-emerald-200" : "text-red-200"}>{formatPercent(outcome.finalReturnPercent)}</p>
                <p className="text-slate-300">Max {formatPercent(outcome.maxGainPercent)}</p>
                <p className="text-cyan-200">Quality {outcome.tradeQualityScore}/100</p>
              </div>
            ))}
          </div>
        </GlassCard>
      </div>
    </main>
  );
}
