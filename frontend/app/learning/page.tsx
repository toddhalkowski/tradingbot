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
  if (["SHADOW_TESTING", "READY_FOR_REVIEW", "READY_FOR_MANUAL_REVIEW", "DRAFT"].includes(status)) return "amber" as const;
  if (["REJECTED", "ROLLED_BACK"].includes(status)) return "red" as const;
  return "slate" as const;
}

export default async function LearningPage() {
  const [status, health, performance, outcomes, features, wallets, suggestions, configs, shadowExits, entryRiskModels] = await Promise.all([
    api.learningStatus(),
    api.learningHealth(),
    api.learningPerformance(),
    api.learningOutcomes(),
    api.learningFeaturePerformance(),
    api.learningWalletPerformance(),
    api.learningSuggestions(),
    api.learningConfigs(),
    api.learningShadowExits(),
    api.learningEntryRiskModels()
  ]);
  const allTime = performance.find((metric) => metric.windowName === "all_time") ?? performance[0];

  return (
    <main className="learning-page min-w-0 space-y-6">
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

      <GlassCard className="overflow-hidden p-0">
        <div className="flex flex-col gap-3 border-b border-cyan-300/10 p-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-200">Learning health</p>
            <p className="mt-1 text-sm text-slate-400">Runtime configuration, data completeness, drift, and promotion safety in one view.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <StatusBadge label={health.status} tone={health.status === "OPERATIONAL" ? "green" : "amber"} />
            <StatusBadge label={`Data · ${health.healthDimensions.data}`} tone={health.healthDimensions.data === "HEALTHY" ? "green" : "amber"} />
            <StatusBadge label={`Evidence · ${health.healthDimensions.evidence.replaceAll("_", " ")}`} tone={health.healthDimensions.evidence === "PROMOTION_EVIDENCE_AVAILABLE" ? "green" : "amber"} />
            <StatusBadge label={`Drift · ${health.drift.status.replaceAll("_", " ")}`} tone={health.drift.status === "STABLE" ? "green" : "amber"} />
            <StatusBadge label="Manual promotion" tone="green" />
          </div>
        </div>
        <div className="grid gap-px bg-cyan-300/10 sm:grid-cols-2 xl:grid-cols-7">
          {[
            ["Active runtime", `V${health.activeStrategy.version} · ${health.activeStrategy.hash.slice(0, 8) || "no hash"}`],
            ["Learning cohort", `${health.cohort.outcomesSinceLastRun}/${health.cohort.nextEvaluationAt} new outcomes`],
            ["V4 challenger", `${health.entryChallenger.acceptedCompletedTrades}/${health.entryChallenger.requiredAcceptedTrades} accepted`],
            ["V5 challenger", `${health.v5Challenger.acceptedCompletedTrades}/${health.v5Challenger.requiredAcceptedTrades} accepted`],
            ["Participant coverage", `${health.completeness.actualParticipantsAvailable}/${health.completeness.total}`],
            ["Run reproducibility", health.reproducibility.resultPersisted ? "Persisted + hashed" : "Awaiting next cohort"],
            ["New replay parity", health.exits.prospectiveReplayIntegrity
              ? health.exits.prospectiveReplayIntegrity.checkedPositions > 0
                ? `${health.exits.prospectiveReplayIntegrity.validPercent?.toFixed(1)}% · target 95%`
                : "Awaiting first new closure"
              : "Awaiting replay"]
          ].map(([label, value]) => (
            <div key={label} className="bg-slate-950/85 p-4">
              <p className="text-[10px] uppercase tracking-[0.16em] text-slate-500">{label}</p>
              <p className="mt-2 text-sm font-semibold text-white">{value}</p>
            </div>
          ))}
        </div>
        <div className="border-t border-cyan-300/10 p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">Actionable learning issues</p>
            <span className="font-mono text-xs text-slate-500">{health.actionableIssues.length}</span>
          </div>
          {health.actionableIssues.length === 0 ? (
            <p className="mt-3 text-sm text-emerald-300">No actionable learning-system faults detected.</p>
          ) : (
            <div className="mt-3 grid gap-2 lg:grid-cols-2">
              {health.actionableIssues.map((issue) => (
                <div key={issue.code} className="rounded-xl border border-amber-300/10 bg-amber-300/[0.04] px-3 py-2">
                  <p className="text-[10px] uppercase tracking-[0.14em] text-amber-200">{issue.code.replaceAll("_", " ")}</p>
                  <p className="mt-1 text-xs leading-5 text-slate-400">{issue.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </GlassCard>

      <section className="grid gap-4 xl:grid-cols-3">
        <GlassCard className="p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-200">V4 comparison funnel</p>
          <div className="mt-4 grid grid-cols-3 gap-3 text-center sm:grid-cols-6">
            {[
              ["Evaluated", health.entryChallenger.funnel.evaluated],
              ["Active setups", health.entryChallenger.funnel.activeOpportunities],
              ["V4 accepted", health.entryChallenger.funnel.accepted],
              ["Purchased", health.entryChallenger.funnel.purchased],
              ["Completed", health.entryChallenger.funnel.completed],
              ["Finalized", health.entryChallenger.funnel.successfullyFinalized]
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl bg-slate-950/70 p-3">
                <p className="font-mono text-lg font-semibold text-white">{value}</p>
                <p className="mt-1 text-[9px] uppercase tracking-wider text-slate-500">{label}</p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-slate-500">
            Top rejection rules: {health.entryChallenger.funnel.rejectedByRule.slice(0, 4).map((item) => `${item.rule} (${item.count})`).join(" · ") || "No V4 rejections recorded"}
          </p>
        </GlassCard>
        <GlassCard className="p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-200">V5 adaptive challenger</p>
          <div className="mt-4 grid grid-cols-3 gap-3 text-center">
            {[
              ["Evaluated", health.v5Challenger.funnel.evaluated],
              ["Accepted", health.v5Challenger.funnel.accepted],
              ["Completed", health.v5Challenger.funnel.acceptedCompleted],
              ["Exit replays", health.v5Challenger.funnel.exitReplaysCompleted],
              ["Win rate", `${health.v5Challenger.compositePolicyMetrics.winRatePercent.toFixed(1)}%`],
              ["Expectancy", `${health.v5Challenger.compositePolicyMetrics.expectancyPercent.toFixed(1)}%`]
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl bg-slate-950/70 p-3">
                <p className="font-mono text-lg font-semibold text-white">{value}</p>
                <p className="mt-1 text-[9px] uppercase tracking-wider text-slate-500">{label}</p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-slate-500">Paper-only · identical V3 opportunities · combined adaptive exit replay · manual promotion only</p>
        </GlassCard>
        <GlassCard className="p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-violet-200">Regime evidence</p>
          <div className="mt-4 space-y-2">
            {health.entryChallenger.measuredRegimes.length === 0 ? (
              <p className="text-sm text-slate-500">No completed V4 regime comparisons yet.</p>
            ) : health.entryChallenger.measuredRegimes.map((regime) => (
              <div key={regime.regime} className="flex items-center justify-between rounded-xl bg-slate-950/70 px-3 py-2">
                <span className="text-xs text-slate-300">{regime.regime.replaceAll("_", " ")}</span>
                <StatusBadge label={`${regime.comparableTrades}/10`} tone={regime.adequatelySampled ? "green" : "amber"} />
              </div>
            ))}
          </div>
        </GlassCard>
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

      <GlassCard className="min-w-0 overflow-hidden p-0">
        <div className="flex flex-col gap-3 border-b border-cyan-300/10 p-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-white">Shadow Exit Lab</h2>
            <p className="mt-1 text-sm text-slate-400">
              Every exit is replayed against the identical paper position. Estimated exit costs are included.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <StatusBadge label="Paired comparison" tone="green" />
            <StatusBadge label="25 trade minimum" tone="amber" />
            <StatusBadge label="No auto-promotion" tone="amber" />
          </div>
        </div>
        <div className="grid gap-px bg-cyan-300/10 md:grid-cols-2 xl:grid-cols-3">
          {shadowExits.map((strategy) => {
            const improved = strategy.meanImprovementPercent > 0;
            return (
              <div key={strategy.strategyName} className="bg-slate-950/80 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs uppercase tracking-[0.14em] text-cyan-200">
                      {strategy.strategyName.replaceAll("_", " ")}
                    </p>
                    <p className="mt-2 text-xs text-slate-500">
                      {strategy.triggeredTrades} triggered · {strategy.comparableTrades}/25 comparable
                    </p>
                  </div>
                  <StatusBadge
                    label={strategy.promotionAllowed ? "Review ready" : "Testing"}
                    tone={strategy.promotionAllowed ? "green" : "amber"}
                  />
                </div>
                <div className="mt-5 grid grid-cols-3 gap-3">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-500">Active</p>
                    <p className="mt-1 font-semibold text-slate-200">{formatPercent(strategy.activeAverageReturnPercent)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-500">Shadow</p>
                    <p className="mt-1 font-semibold text-cyan-100">{formatPercent(strategy.shadowAverageReturnPercent)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-500">Difference</p>
                    <p className={`mt-1 font-semibold ${improved ? "text-emerald-300" : "text-red-200"}`}>
                      {formatPercent(strategy.meanImprovementPercent)}
                    </p>
                  </div>
                </div>
                <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-violet-400"
                    style={{ width: `${Math.min(100, strategy.comparableTrades / 25 * 100)}%` }}
                  />
                </div>
                <p className="mt-3 text-[11px] text-slate-500">
                  Paired t-score {strategy.pairedTStatistic.toFixed(2)} · win rate {formatPercent(strategy.shadowWinRate)}
                </p>
              </div>
            );
          })}
        </div>
      </GlassCard>

      <GlassCard className="min-w-0 overflow-hidden p-0">
        <div className="flex flex-col gap-3 border-b border-cyan-300/10 p-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-white">Entry-Risk Model Arena</h2>
            <p className="mt-1 text-sm text-slate-400">
              Chronological training, calibration, and untouched validation. Lower Brier and log-loss are better.
            </p>
          </div>
          <div className="flex gap-2">
            <StatusBadge label="Interpretable" tone="green" />
            <StatusBadge label="Manual promotion" tone="amber" />
          </div>
        </div>
        {entryRiskModels.length === 0 ? (
          <p className="p-6 text-center text-sm text-slate-400">At least 30 same-strategy completed trades are required to train the first calibrated model.</p>
        ) : (
          <div className="grid gap-px bg-cyan-300/10 md:grid-cols-2">
            {entryRiskModels.slice(0, 2).map((model) => {
              const metrics = model.validationMetrics ?? {};
              const drivers = model.explanation?.globalImportance?.slice(0, 3) ?? [];
              return (
                <div key={model.id} className="bg-slate-950/80 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs uppercase tracking-[0.14em] text-cyan-200">{model.role}</p>
                      <p className="mt-1 font-semibold text-white">{model.modelName.replaceAll("_", " ")}</p>
                    </div>
                    <StatusBadge
                      label={model.status.replaceAll("_", " ")}
                      tone={model.status === "READY_FOR_MANUAL_REVIEW" ? "green" : "amber"}
                    />
                  </div>
                  <div className="mt-5 grid grid-cols-3 gap-3 text-sm">
                    <div><p className="text-[10px] uppercase text-slate-500">Brier</p><p className="mt-1 text-white">{metrics.brierScore?.toFixed(3) ?? "N/A"}</p></div>
                    <div><p className="text-[10px] uppercase text-slate-500">Log loss</p><p className="mt-1 text-white">{metrics.logLoss?.toFixed(3) ?? "N/A"}</p></div>
                    <div><p className="text-[10px] uppercase text-slate-500">AUC</p><p className="mt-1 text-white">{metrics.auc?.toFixed(3) ?? "N/A"}</p></div>
                  </div>
                  <p className="mt-4 text-xs text-slate-500">
                    Train {model.trainingCount} · calibrate {model.calibrationCount} · validate {model.validationCount}
                  </p>
                  {drivers.length > 0 && (
                    <p className="mt-3 text-xs text-slate-400">
                      Strongest drivers: {drivers.map((driver) => driver.feature.replaceAll("_", " ")).join(", ")}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </GlassCard>

      <div className="grid min-w-0 gap-6 2xl:grid-cols-2">
        <GlassCard className="min-w-0 overflow-hidden p-0">
          <div className="border-b border-cyan-300/10 p-4">
            <h2 className="text-lg font-semibold text-white">Strategy Suggestions</h2>
            <p className="mt-1 text-sm text-slate-400">Stored suggestions only. No source code rewrite and no auto-promotion.</p>
          </div>
          {suggestions.length === 0 ? (
            <div className="grid min-h-32 place-items-center px-6 py-8 text-center">
              <div>
                <p className="text-sm font-medium text-slate-300">No strategy suggestions yet</p>
                <p className="mx-auto mt-2 max-w-md text-xs leading-5 text-slate-500">
                  The engine needs more completed paper trades before it recommends a configuration change.
                </p>
              </div>
            </div>
          ) : (
            <div className="learning-table-scroll max-w-full overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-slate-950/70 text-xs uppercase tracking-[0.14em] text-slate-500">
                <tr>
                  {["Parameter", "Current", "Suggested", "Confidence", "Sample", "Risk", "Status"].map((header) => (
                    <th key={header} className="px-4 py-3">{header}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-cyan-300/10">
                {suggestions.map((suggestion) => (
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
          )}
        </GlassCard>

        <GlassCard className="min-w-0 overflow-hidden p-0">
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

      <GlassCard className="min-w-0 overflow-hidden p-0">
        <div className="border-b border-cyan-300/10 p-4">
          <h2 className="text-lg font-semibold text-white">Feature Performance</h2>
          <p className="mt-1 text-sm text-slate-400">Which entry features are helping or hurting paper trades.</p>
        </div>
        <div className="learning-table-scroll max-w-full overflow-x-auto">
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

      <div className="grid min-w-0 gap-6 xl:grid-cols-2">
        <GlassCard className="min-w-0 overflow-hidden p-0">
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

        <GlassCard className="min-w-0 overflow-hidden p-0">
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
