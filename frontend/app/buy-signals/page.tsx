import { GlassCard } from "@/components/ui/glass-card";
import { StatusBadge } from "@/components/ui/status-badge";
import { api } from "@/lib/api/client";
import { formatCompact, formatCurrency, formatPercent, shortAddress } from "@/lib/utils/format";

function recTone(recommendation: string) {
  if (recommendation === "BUY_NOW") return "green" as const;
  if (recommendation === "STRONG_WATCH" || recommendation === "WATCH") return "cyan" as const;
  if (recommendation === "WAIT_FOR_CONFIRMATION" || recommendation === "WEAK_WATCH") return "amber" as const;
  return "red" as const;
}

export default async function BuySignalsPage() {
  const [signals, status] = await Promise.all([
    api.buySignals(),
    api.buyStrategyStatus()
  ]);

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-emerald-300/10 bg-slate-950/70 p-6 shadow-glow">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-emerald-200/80">Rules-based buy strategy</p>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white md:text-4xl">Buy Signals</h1>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-300">
              Signals use DEX Screener market data and top-20 smart-wallet confirmation. Real auto-buying is disabled;
              BUY_NOW creates a signal and paper entry only.
            </p>
          </div>
          <StatusBadge label="Signals only. Not financial advice." tone="amber" />
        </div>
      </section>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <GlassCard>
          <p className="text-xs text-slate-400">Strategy</p>
          <p className="mt-2 text-2xl font-semibold text-white">{status.enabled ? "Enabled" : "Disabled"}</p>
        </GlassCard>
        <GlassCard>
          <p className="text-xs text-slate-400">BUY_NOW</p>
          <p className="mt-2 text-3xl font-semibold text-emerald-200">{status.buyNowCount}</p>
        </GlassCard>
        <GlassCard>
          <p className="text-xs text-slate-400">Strong watch</p>
          <p className="mt-2 text-3xl font-semibold text-cyan-200">{status.strongWatchCount}</p>
        </GlassCard>
        <GlassCard>
          <p className="text-xs text-slate-400">Max position</p>
          <p className="mt-2 text-3xl font-semibold text-white">${status.activeRiskLimits.maxPositionUsd}</p>
        </GlassCard>
      </div>

      <GlassCard className="overflow-hidden p-0">
        <div className="flex items-center justify-between border-b border-cyan-300/10 px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold text-white">Latest Buy Signals</h2>
            <p className="text-sm text-slate-400">Compact view of score, setup, market data, and smart-wallet confirmation.</p>
          </div>
          <StatusBadge label={`${signals.length} rows`} tone="slate" />
        </div>

        {signals.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-lg font-semibold text-white">No buy signals stored yet.</p>
            <p className="mt-2 text-sm text-slate-400">Run the buy strategy or evaluate a token to populate this table.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] text-left text-sm">
              <thead className="bg-slate-950/70 text-xs uppercase tracking-[0.16em] text-slate-500">
                <tr>
                  <th className="px-5 py-3">Token</th>
                  <th className="px-5 py-3">Setup</th>
                  <th className="px-5 py-3">Recommendation</th>
                  <th className="px-5 py-3 text-right">Score</th>
                  <th className="px-5 py-3 text-right">Size</th>
                  <th className="px-5 py-3 text-right">MCap</th>
                  <th className="px-5 py-3 text-right">Liq</th>
                  <th className="px-5 py-3 text-right">Vol 5m</th>
                  <th className="px-5 py-3 text-right">5m</th>
                  <th className="px-5 py-3 text-right">Wallets</th>
                  <th className="px-5 py-3">Risk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cyan-300/10">
                {signals.map((signal) => (
                  <tr key={signal.id} className="hover:bg-cyan-300/5">
                    <td className="px-5 py-4">
                      <p className="font-semibold text-white">${signal.tokenSymbol ?? "N/A"}</p>
                      <p className="mt-1 font-mono text-xs text-cyan-100">{shortAddress(signal.tokenAddress)}</p>
                    </td>
                    <td className="px-5 py-4 text-xs text-slate-300">{signal.setupType.replaceAll("_", " ")}</td>
                    <td className="px-5 py-4">
                      <StatusBadge label={signal.recommendation.replaceAll("_", " ")} tone={recTone(signal.recommendation)} />
                      {signal.rejectionReason ? <p className="mt-2 max-w-xs text-xs text-red-200">{signal.rejectionReason}</p> : null}
                    </td>
                    <td className="px-5 py-4 text-right font-mono text-white">{signal.buyScore}/100</td>
                    <td className="px-5 py-4 text-right font-mono text-slate-200">
                      {signal.suggestedPositionUsd ? formatCurrency(signal.suggestedPositionUsd, 0) : "N/A"}
                    </td>
                    <td className="px-5 py-4 text-right font-mono text-slate-200">
                      {signal.marketCap ? `$${formatCompact(signal.marketCap)}` : "N/A"}
                    </td>
                    <td className="px-5 py-4 text-right font-mono text-slate-200">
                      {signal.liquidityUsd ? `$${formatCompact(signal.liquidityUsd)}` : "N/A"}
                    </td>
                    <td className="px-5 py-4 text-right font-mono text-slate-200">
                      {signal.volume5m ? `$${formatCompact(signal.volume5m)}` : "N/A"}
                    </td>
                    <td className="px-5 py-4 text-right font-mono">
                      <span className={(signal.priceChange5m ?? 0) >= 0 ? "text-emerald-200" : "text-red-200"}>
                        {signal.priceChange5m === null ? "N/A" : formatPercent(signal.priceChange5m)}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-right font-mono text-slate-200">
                      {signal.smartWalletBuys30m}/{signal.smartWalletSells30m}
                    </td>
                    <td className="px-5 py-4">
                      <StatusBadge label={signal.riskLevel} tone={signal.riskLevel === "medium" ? "green" : signal.riskLevel === "high" ? "amber" : "red"} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </GlassCard>

      <GlassCard>
        <h2 className="text-lg font-semibold text-white">Strategy Config</h2>
        <p className="mt-2 text-sm text-slate-400">
          This strategy generates signals only. Real auto-buying must remain disabled until manual approval,
          paper-trading validation, slippage controls, max position size, and audit logs are confirmed.
        </p>
        <div className="mt-4 grid gap-3 text-sm md:grid-cols-2 xl:grid-cols-4">
          <p className="rounded-xl border border-cyan-300/10 bg-slate-950/50 p-3 text-slate-300">Max open positions: {status.activeRiskLimits.maxOpenPositions}</p>
          <p className="rounded-xl border border-cyan-300/10 bg-slate-950/50 p-3 text-slate-300">Max buys/day: {status.activeRiskLimits.maxBuysPerDay}</p>
          <p className="rounded-xl border border-cyan-300/10 bg-slate-950/50 p-3 text-slate-300">Daily loss limit: ${status.activeRiskLimits.maxDailyLossUsd}</p>
          <p className="rounded-xl border border-cyan-300/10 bg-slate-950/50 p-3 text-slate-300">Real auto-buy: {status.realAutoBuyEnabled ? "Enabled" : "Disabled"}</p>
        </div>
      </GlassCard>
    </div>
  );
}
