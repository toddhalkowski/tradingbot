import { GlassCard } from "@/components/ui/glass-card";
import { StatusBadge } from "@/components/ui/status-badge";
import { api } from "@/lib/api/client";
import { formatCurrency, formatPercent, shortAddress } from "@/lib/utils/format";

function actionTone(action?: string | null) {
  if (action === "SELL_FULL") return "red" as const;
  if (action === "SELL_PARTIAL") return "amber" as const;
  if (action === "HOLD") return "cyan" as const;
  return "slate" as const;
}

export default async function SellSignalsPage() {
  const [positions, telemetry] = await Promise.all([
    api.sellSignals(),
    api.sellSignalTelemetry()
  ]);

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-cyan-300/10 bg-slate-950/70 p-6 shadow-glow">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-cyan-200/80">Paper sell-signal engine</p>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white md:text-4xl">Paper exits for meme-coin positions</h1>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-300">
              The engine previews trim or exit signals using stored DEX Screener snapshots and tracked smart-wallet sell clusters.
              It never executes trades, connects private keys, or signs transactions.
            </p>
          </div>
          <StatusBadge label="Paper-only. Not financial advice." tone="amber" />
        </div>
      </section>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <GlassCard>
          <p className="text-xs text-slate-400">Open paper positions</p>
          <p className="mt-2 text-3xl font-semibold text-white">{telemetry.openPositionCount}</p>
        </GlassCard>
        <GlassCard>
          <p className="text-xs text-slate-400">Sell-full signals</p>
          <p className="mt-2 text-3xl font-semibold text-red-200">{telemetry.sellFullCount}</p>
        </GlassCard>
        <GlassCard>
          <p className="text-xs text-slate-400">Partial trim signals</p>
          <p className="mt-2 text-3xl font-semibold text-amber-200">{telemetry.sellPartialCount}</p>
        </GlassCard>
        <GlassCard>
          <p className="text-xs text-slate-400">Average confidence</p>
          <p className="mt-2 text-3xl font-semibold text-cyan-100">{Math.round(telemetry.averageConfidence * 100)}%</p>
        </GlassCard>
      </div>

      <GlassCard className="overflow-hidden p-0">
        <div className="flex items-center justify-between border-b border-cyan-300/10 px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold text-white">Open Paper Positions</h2>
            <p className="text-sm text-slate-400">Signals are generated from current snapshots and smart-wallet sell activity.</p>
          </div>
          <StatusBadge label={`${positions.length} rows`} tone="slate" />
        </div>

        {positions.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-lg font-semibold text-white">No open paper positions yet.</p>
            <p className="mt-2 text-sm text-slate-400">
              When smart-wallet paper entries are saved, this page will show suggested trim/exit signals.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead className="bg-slate-950/70 text-xs uppercase tracking-[0.16em] text-slate-500">
                <tr>
                  <th className="px-5 py-3">Token</th>
                  <th className="px-5 py-3 text-right">Entry</th>
                  <th className="px-5 py-3 text-right">Current</th>
                  <th className="px-5 py-3 text-right">Return</th>
                  <th className="px-5 py-3">Signal</th>
                  <th className="px-5 py-3 text-right">Confidence</th>
                  <th className="px-5 py-3">Reason</th>
                  <th className="px-5 py-3 text-right">Slippage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cyan-300/10">
                {positions.map((row) => (
                  <tr key={row.position.id} className="hover:bg-cyan-300/5">
                    <td className="px-5 py-4">
                      <p className="font-mono text-xs text-cyan-100">{shortAddress(row.position.tokenAddress)}</p>
                      <p className="mt-1 text-xs text-slate-500">Pair {shortAddress(row.position.pairAddress)}</p>
                    </td>
                    <td className="px-5 py-4 text-right font-mono text-slate-200">
                      {formatCurrency(row.position.entryPriceUsd, 8)}
                    </td>
                    <td className="px-5 py-4 text-right font-mono text-slate-200">
                      {row.snapshot ? formatCurrency(row.snapshot.priceUsd, 8) : "N/A"}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <span className={row.preview && row.preview.currentReturnPct >= 0 ? "text-emerald-200" : "text-red-200"}>
                        {row.preview ? formatPercent(row.preview.currentReturnPct) : "N/A"}
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      <StatusBadge label={row.preview?.action.replace("_", " ") ?? "Not evaluated"} tone={actionTone(row.preview?.action)} />
                      <p className="mt-2 text-xs text-slate-500">{row.preview?.signalType ?? row.error ?? "Waiting for snapshot"}</p>
                    </td>
                    <td className="px-5 py-4 text-right font-mono text-slate-200">
                      {row.preview ? `${Math.round(row.preview.confidence * 100)}%` : "N/A"}
                    </td>
                    <td className="px-5 py-4">
                      <p className="max-w-xs text-xs leading-5 text-slate-300">
                        {row.preview?.reason[0]?.detail ?? row.error ?? "No reason available."}
                      </p>
                    </td>
                    <td className="px-5 py-4 text-right font-mono text-slate-200">
                      {row.simulatedFill ? `${row.simulatedFill.expectedSlippageBps} bps` : "N/A"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </GlassCard>

      <GlassCard>
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-white">Backtest Results</h2>
            <p className="text-sm text-slate-400">Latest stored paper sell-strategy runs.</p>
          </div>
          <StatusBadge label="Manual run via API" tone="cyan" />
        </div>

        <div className="mt-4 grid gap-3">
          {telemetry.latestBacktests.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-cyan-300/15 p-5 text-sm text-slate-400">
              No backtests have been run yet. Use <span className="font-mono text-cyan-100">POST /api/backtests/sell-strategy/run</span> to create one.
            </p>
          ) : (
            telemetry.latestBacktests.map((run) => (
              <div key={run.id} className="grid gap-3 rounded-2xl border border-cyan-300/10 bg-slate-950/50 p-4 md:grid-cols-5">
                <div className="md:col-span-2">
                  <p className="font-mono text-xs text-cyan-100">{shortAddress(run.id)}</p>
                  <p className="mt-1 text-xs text-slate-500">{run.strategyVersion}</p>
                </div>
                <p className="text-sm text-slate-300">Positions: {run.positionCount}</p>
                <p className="text-sm text-slate-300">Avg: {run.averageReturnPct === null ? "N/A" : formatPercent(run.averageReturnPct)}</p>
                <StatusBadge label={run.status} tone={run.status === "completed" ? "green" : run.status === "failed" ? "red" : "amber"} />
              </div>
            ))
          )}
        </div>
      </GlassCard>
    </div>
  );
}
