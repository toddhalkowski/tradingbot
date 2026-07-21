import Link from "next/link";
import { GlassCard } from "@/components/ui/glass-card";
import { StatusBadge } from "@/components/ui/status-badge";
import { api } from "@/lib/api/client";
import { formatCompact, formatCurrency, formatPercent, shortAddress } from "@/lib/utils/format";

function statusTone(status: string) {
  if (status === "paper_entered") return "green" as const;
  if (status === "qualified_not_entered" || status === "watching") return "cyan" as const;
  if (status === "rejected") return "red" as const;
  return "amber" as const;
}

function recommendationTone(recommendation: string) {
  if (recommendation === "BUY_NOW") return "green" as const;
  if (["STRONG_WATCH", "WATCH"].includes(recommendation)) return "cyan" as const;
  if (["WAIT_FOR_CONFIRMATION", "WEAK_WATCH", "NOT_EVALUATED"].includes(recommendation)) return "amber" as const;
  return "red" as const;
}

function prettyStatus(status: string) {
  return status.replaceAll("_", " ");
}

function money(value: number | null, digits = 0) {
  return value === null || !Number.isFinite(value) ? "N/A" : formatCurrency(value, digits);
}

function compactMoney(value: number | null) {
  return value === null || !Number.isFinite(value) ? "N/A" : `$${formatCompact(value)}`;
}

function percent(value: number | null) {
  return value === null || !Number.isFinite(value) ? "N/A" : formatPercent(value);
}

function scoreWidth(value: number, kind: string) {
  const max = kind === "penalty" ? 30 : 20;
  return `${Math.min(100, Math.max(6, Math.abs(value) / max * 100))}%`;
}

export default async function DecisionDebuggerPage() {
  const [debuggerData, paperStatus] = await Promise.all([
    api.tradeDecisionDebugger(),
    api.paperTradingStatus()
  ]);
  const decisions = debuggerData.decisions;

  return (
    <main className="space-y-6">
      <section className="rounded-3xl border border-cyan-300/10 bg-slate-950/70 p-6 shadow-glow">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-cyan-200/80">Trade decision debugger</p>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white md:text-4xl">Why the bot did or did not enter</h1>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-300">
              Read-only explanation of each paper-trading decision: failed filters, risk gates, smart-wallet confirmation,
              score breakdown, and what needs to improve before a token can qualify.
            </p>
          </div>
          <StatusBadge label="Diagnostics only. No real trading." tone="amber" />
        </div>
      </section>

      <GlassCard className="border-amber-300/20 bg-amber-400/5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-200/80">Paper validation readiness</p>
            <h2 className="mt-2 text-xl font-semibold text-white">
              {paperStatus.readiness.completedTrades} / {paperStatus.readiness.targetCompletedTrades} completed paper trades
            </h2>
            <p className="mt-2 text-sm text-slate-300">{paperStatus.readiness.message}</p>
          </div>
          <div className="min-w-64">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Evidence collected</span>
              <span>{paperStatus.readiness.progressPercent}%</span>
            </div>
            <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-800">
              <div className="h-full rounded-full bg-amber-300" style={{ width: `${paperStatus.readiness.progressPercent}%` }} />
            </div>
            <p className="mt-2 text-xs text-amber-100/70">Real trading remains disabled even after this review threshold is reached.</p>
          </div>
        </div>
      </GlassCard>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-6">
        {[
          ["Total", debuggerData.summary.total, "slate" as const],
          ["Paper entered", debuggerData.summary.paperEntered, "green" as const],
          ["Qualified, waiting", debuggerData.summary.qualifiedNotEntered, "cyan" as const],
          ["Watching", debuggerData.summary.watching, "cyan" as const],
          ["Rejected", debuggerData.summary.rejected, "red" as const],
          ["Not evaluated", debuggerData.summary.notEvaluated, "amber" as const]
        ].map(([label, value, tone]) => (
          <GlassCard key={label as string} className="p-4">
            <p className="text-xs uppercase tracking-[0.18em] text-slate-500">{label}</p>
            <p className={`mt-2 text-3xl font-semibold ${tone === "green" ? "text-emerald-200" : tone === "red" ? "text-red-200" : tone === "amber" ? "text-amber-200" : "text-white"}`}>
              {String(value)}
            </p>
          </GlassCard>
        ))}
      </section>

      <GlassCard>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-white">Current Entry Gates</h2>
            <p className="mt-1 text-sm text-slate-400">These are the main conditions used to reject or approve paper-trade entries.</p>
          </div>
          <Link href="/buy-signals" className="text-sm font-semibold text-cyan-200 hover:text-cyan-100">
            View buy signals
          </Link>
        </div>
        <div className="mt-4 grid gap-3 text-sm md:grid-cols-2 xl:grid-cols-4">
          <p className="rounded-xl border border-cyan-300/10 bg-slate-950/50 p-3 text-slate-300">Min liquidity: {money(Number(debuggerData.config.minLiquidityUsd ?? 0))}</p>
          <p className="rounded-xl border border-cyan-300/10 bg-slate-950/50 p-3 text-slate-300">Min 5m volume: {money(Number(debuggerData.config.minVolume5mUsd ?? 0))}</p>
          <p className="rounded-xl border border-cyan-300/10 bg-slate-950/50 p-3 text-slate-300">Min market cap: {money(Number(debuggerData.config.minMarketCapUsd ?? 0))}</p>
          <p className="rounded-xl border border-cyan-300/10 bg-slate-950/50 p-3 text-slate-300">Max position: {money(Number(debuggerData.config.maxPositionUsd ?? 0))}</p>
        </div>
      </GlassCard>

      {decisions.length === 0 ? (
        <GlassCard className="p-8 text-center">
          <h2 className="text-xl font-semibold text-white">No decisions to debug yet.</h2>
          <p className="mt-2 text-sm text-slate-400">Run the buy strategy or ingest DEX Screener tokens to populate this page.</p>
        </GlassCard>
      ) : (
        <section className="space-y-4">
          {decisions.map((decision) => (
            <GlassCard key={`${decision.type}-${decision.id}`} className="overflow-hidden p-0">
              <div className="border-b border-cyan-300/10 p-5">
                <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-xl font-semibold text-white">${decision.token.symbol ?? "N/A"}</h2>
                      <StatusBadge label={prettyStatus(decision.decisionStatus)} tone={statusTone(decision.decisionStatus)} />
                      <StatusBadge label={prettyStatus(decision.recommendation)} tone={recommendationTone(decision.recommendation)} />
                      <StatusBadge label={decision.type === "evaluated" ? "evaluated" : "not evaluated"} tone={decision.type === "evaluated" ? "green" : "amber"} />
                    </div>
                    <p className="mt-2 text-sm text-slate-400">{decision.token.name ?? "Unknown token"} · {shortAddress(decision.token.tokenAddress)}</p>
                    <p className="mt-3 max-w-4xl text-sm leading-6 text-slate-300">
                      <span className="font-semibold text-white">Next condition:</span> {decision.nextConditionToImprove}
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-right sm:grid-cols-4 xl:min-w-[520px]">
                    <div>
                      <p className="text-xs text-slate-500">Score</p>
                      <p className="mt-1 font-mono text-lg text-white">{decision.buyScore === null ? "N/A" : `${decision.buyScore}/100`}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Risk</p>
                      <p className="mt-1 font-mono text-lg text-white">{decision.riskLevel}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Paper status</p>
                      <p className="mt-1 font-mono text-sm text-cyan-100">{prettyStatus(decision.paperTradeStatus)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Age</p>
                      <p className="mt-1 font-mono text-lg text-white">{decision.market.pairAgeMinutes === null ? "N/A" : `${decision.market.pairAgeMinutes}m`}</p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid gap-0 xl:grid-cols-[1.05fr_0.95fr]">
                <div className="space-y-4 border-b border-cyan-300/10 p-5 xl:border-b-0 xl:border-r">
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    <Metric label="Price" value={decision.market.priceUsd === null ? "N/A" : String(decision.market.priceUsd)} />
                    <Metric label="Market cap" value={compactMoney(decision.market.marketCap)} />
                    <Metric label="Liquidity" value={compactMoney(decision.market.liquidityUsd)} />
                    <Metric label="Vol 5m / 1h" value={`${compactMoney(decision.market.volume5m)} / ${compactMoney(decision.market.volume1h)}`} />
                    <Metric label="Txns 5m" value={`${decision.market.buys5m ?? 0} buys / ${decision.market.sells5m ?? 0} sells`} />
                    <Metric label="Txns 1h" value={`${decision.market.buys1h ?? 0} buys / ${decision.market.sells1h ?? 0} sells`} />
                    <Metric label="Change 5m" value={percent(decision.market.priceChange5m)} />
                    <Metric label="Change 1h" value={percent(decision.market.priceChange1h)} />
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-white">Failed Filters and Risk Gates</h3>
                    {decision.failedFilters.length === 0 ? (
                      <p className="mt-3 rounded-xl border border-emerald-300/15 bg-emerald-400/10 p-3 text-sm text-emerald-100">
                        No hard-gate failures were stored for this decision.
                      </p>
                    ) : (
                      <div className="mt-3 space-y-2">
                        {decision.failedFilters.map((filter) => (
                          <div key={filter.reasonType} className="rounded-xl border border-red-300/15 bg-red-400/10 p-3">
                            <p className="text-sm font-semibold text-red-100">{filter.message}</p>
                            <p className="mt-1 text-xs leading-5 text-red-100/75">{filter.target}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-white">Passed / Informational Checks</h3>
                    {decision.passedFilters.length === 0 ? (
                      <p className="mt-3 text-sm text-slate-500">No passed checks were stored for this row.</p>
                    ) : (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {decision.passedFilters.map((filter) => (
                          <StatusBadge key={filter.reasonType} label={filter.message} tone="green" />
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-5 p-5">
                  <div>
                    <h3 className="text-sm font-semibold text-white">Score Breakdown</h3>
                    {decision.scoreBreakdown.length === 0 ? (
                      <p className="mt-3 text-sm text-slate-500">Score has not been calculated for this token yet.</p>
                    ) : (
                      <div className="mt-3 space-y-3">
                        {decision.scoreBreakdown.map((component) => (
                          <div key={component.label}>
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-slate-400">{component.label}</span>
                              <span className={component.kind === "penalty" ? "font-mono text-red-200" : "font-mono text-cyan-100"}>{component.value}</span>
                            </div>
                            <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-800">
                              <div
                                className={component.kind === "penalty" ? "h-full rounded-full bg-red-300" : "h-full rounded-full bg-cyan-300"}
                                style={{ width: scoreWidth(component.value, component.kind) }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rounded-2xl border border-cyan-300/10 bg-slate-950/50 p-4">
                    <h3 className="text-sm font-semibold text-white">Smart-Wallet Confirmation</h3>
                    <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                      <Metric label="Level" value={decision.smartWalletConfirmation.level} />
                      <Metric label="30m flow" value={`${decision.smartWalletConfirmation.buys30m} buys / ${decision.smartWalletConfirmation.sells30m} sells`} />
                      <Metric label="2h buys" value={String(decision.smartWalletConfirmation.buys2h)} />
                      <Metric label="Net flow" value={money(decision.smartWalletConfirmation.netFlowUsd)} />
                      <Metric label="Avg wallet score" value={decision.smartWalletConfirmation.averageWalletScore === null ? "N/A" : decision.smartWalletConfirmation.averageWalletScore.toFixed(1)} />
                      <Metric label="Best wallet score" value={decision.smartWalletConfirmation.highestWalletScore === null ? "N/A" : String(decision.smartWalletConfirmation.highestWalletScore)} />
                    </div>
                  </div>

                  {decision.warnings.length > 0 ? (
                    <div>
                      <h3 className="text-sm font-semibold text-white">Warnings</h3>
                      <div className="mt-3 space-y-2">
                        {decision.warnings.map((warning) => (
                          <p key={warning.reasonType} className="rounded-xl border border-amber-300/15 bg-amber-400/10 p-3 text-sm text-amber-100">
                            {warning.message}
                          </p>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap gap-3">
                    {decision.token.dexScreenerUrl ? (
                      <a className="text-sm font-semibold text-cyan-200 hover:text-cyan-100" href={decision.token.dexScreenerUrl} target="_blank" rel="noreferrer">
                        Open DEX Screener
                      </a>
                    ) : null}
                    <Link className="text-sm font-semibold text-slate-300 hover:text-white" href="/coins">
                      Coins page
                    </Link>
                  </div>
                </div>
              </div>
            </GlassCard>
          ))}
        </section>
      )}
    </main>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-cyan-300/10 bg-slate-950/50 p-3">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="mt-1 break-words font-mono text-sm text-slate-100">{value}</p>
    </div>
  );
}
