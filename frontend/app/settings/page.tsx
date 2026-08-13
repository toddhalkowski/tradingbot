import { GlassCard } from "@/components/ui/glass-card";
import { StatusBadge } from "@/components/ui/status-badge";
import { api } from "@/lib/api/client";

export default async function SettingsPage() {
  const [paper, status, helius] = await Promise.all([
    api.paperTradingStatus(),
    api.liveStatus(),
    api.heliusHealth()
  ]);
  const solanaRead = status.solanaWalletTracking;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm uppercase tracking-[0.28em] text-cyan-200/70">Settings</p>
        <h2 className="mt-2 text-3xl font-semibold text-white">Risk controls and data status</h2>
        <p className="mt-3 max-w-2xl text-slate-400">Public market data, wallet tracking, Telegram alerts, and portfolio controls. Auto trading is intentionally disabled.</p>
      </div>

      <GlassCard>
        <h2 className="text-xl font-semibold text-white">Data source status</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <StatusBadge label={solanaRead.rpc.online ? "Solana RPC online" : "Solana RPC offline"} tone={solanaRead.rpc.online ? "green" : "slate"} />
          <StatusBadge label={solanaRead.websocket.connected ? `Solana WSS connected (${solanaRead.websocket.activeSubscriptions})` : "Solana WSS disconnected"} tone={solanaRead.websocket.connected ? "green" : "slate"} />
          <StatusBadge label={solanaRead.pollingFallback.active ? `Wallet polling ${solanaRead.pollingFallback.intervalMs}ms` : "Wallet polling inactive"} tone={solanaRead.pollingFallback.active ? "amber" : "slate"} />
          <StatusBadge label={status.dexScreener.restHealthy ? "DEX Screener public API connected" : "DEX Screener unavailable"} tone={status.dexScreener.restHealthy ? "cyan" : "slate"} />
          <StatusBadge label={status.database.connected ? "Railway PostgreSQL connected" : "Database offline"} tone={status.database.connected ? "green" : "slate"} />
          <StatusBadge label={status.telegram.enabled ? "Telegram alerts enabled" : "Telegram alerts disabled"} tone={status.telegram.enabled ? "green" : "amber"} />
          <StatusBadge label="Birdeye not connected" tone="slate" />
          <StatusBadge label="Jupiter not connected" tone="slate" />
          <StatusBadge label="Phantom disabled" tone="amber" />
        </div>
      </GlassCard>

      <GlassCard>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[0.24em] text-cyan-200/65">On-chain intelligence</p>
            <h2 className="mt-2 text-xl font-semibold text-white">Helius health</h2>
          </div>
          <StatusBadge label={helius.configured ? `Helius ${helius.mode.toLowerCase()}` : "Helius unavailable"} tone={helius.configured ? "cyan" : "slate"} />
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ["Estimated credits today", `${helius.usage.estimatedCredits} / ${helius.usage.budgetLimit}`],
            ["Projected monthly", helius.usage.estimatedMonthlyCreditsAtCurrentRate.toLocaleString()],
            ["Average RPC latency", helius.usage.averageLatencyMs === null ? "Awaiting data" : `${helius.usage.averageLatencyMs} ms`],
            ["Budget blocks / errors", `${helius.usage.budgetBlocked} / ${helius.usage.errors}`],
            ["Participant coverage", `${helius.coverage24h.usableParticipantObservations} usable / ${helius.coverage24h.participantObservations}`],
            ["Average 5m coverage", helius.coverage24h.averageCoveragePercent === null ? "Awaiting data" : `${Math.round(helius.coverage24h.averageCoveragePercent)}%`],
            ["Ownership observations", String(helius.coverage24h.ownershipObservations)],
            ["Wallet polls healthy", `${helius.walletPolling.recentSuccessfulPolls} / ${helius.walletPolling.activeWallets}`],
            ["Validation sample", `${helius.validation.validatedSignals} / ${helius.validation.targetSampleSize}`],
            ["Matched trade outcomes", String(helius.predictiveValue.matchedTrades)],
            ["Signal-linked net return", helius.predictiveValue.averageNetReturnPercent === null ? "Awaiting data" : `${helius.predictiveValue.averageNetReturnPercent.toFixed(2)}%`]
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl border border-cyan-400/10 bg-black/20 p-4">
              <p className="text-[11px] uppercase tracking-[0.18em] text-slate-500">{label}</p>
              <p className="mt-2 text-lg font-semibold text-slate-100">{value}</p>
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <StatusBadge label={`Entry ${helius.usage.entryCandidateRequests}`} tone="cyan" />
          <StatusBadge label={`Wallet ${helius.usage.qualifiedWalletRequests}`} tone="green" />
          <StatusBadge label={`Safety ${helius.usage.openPositionRequests}`} tone="amber" />
          <StatusBadge label={`General ${helius.usage.generalEnrichmentRequests}`} tone="slate" />
          <StatusBadge label={helius.usage.reconciliationStatus === "RECONCILED" ? "Usage reconciled" : "Provider billing pending"} tone={helius.usage.reconciliationStatus === "RECONCILED" ? "green" : "slate"} />
        </div>
      </GlassCard>

      <GlassCard>
        <h2 className="text-xl font-semibold text-white">Effective production controls</h2>
        <p className="mt-2 text-sm text-slate-400">
          Read directly from the running backend. Changes require an authenticated backend mutation; this page does not display placeholder controls.
        </p>
        <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <StatusBadge label={paper.enabled ? "Paper trading enabled" : "Paper trading disabled"} tone={paper.enabled ? "green" : "amber"} />
          <StatusBadge label={paper.paperAutoBuyEnabled ? "Paper auto-buy enabled" : "Paper auto-buy disabled"} tone={paper.paperAutoBuyEnabled ? "cyan" : "slate"} />
          <StatusBadge label={paper.paperAutoSellEnabled ? "Paper auto-sell enabled" : "Paper auto-sell disabled"} tone={paper.paperAutoSellEnabled ? "cyan" : "slate"} />
          <StatusBadge label={paper.realTradingEnabled ? "Real trading enabled" : "Real trading disabled"} tone={paper.realTradingEnabled ? "amber" : "green"} />
        </div>
        <p className="mt-5 text-sm text-slate-400">{paper.readiness.message}</p>
      </GlassCard>
    </div>
  );
}
