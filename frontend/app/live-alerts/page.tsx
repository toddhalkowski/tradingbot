import { Activity, RadioTower, Timer, Zap } from "lucide-react";
import { LiveAlertsTable } from "@/components/live-alerts/LiveAlertsTable";
import { GlassCard } from "@/components/ui/glass-card";
import { StatusBadge } from "@/components/ui/status-badge";
import { api } from "@/lib/api/client";

export default async function LiveAlertsPage() {
  const [alerts, latency, status] = await Promise.all([
    api.liveAlerts(),
    api.notificationLatency(),
    api.liveStatus()
  ]);

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-cyan-300/15 bg-black/60 p-6">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <p className="text-sm uppercase tracking-[0.28em] text-cyan-200/70">Market signal log</p>
            <h1 className="mt-2 text-3xl font-semibold text-white md:text-5xl">Live Alerts</h1>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-400">
              Real DEX Screener signals, Telegram delivery status, and end-to-end latency. No read/unread inbox behavior and no trade execution.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <StatusBadge label={status.telegram.enabled ? "Telegram enabled" : "Telegram manual/setup"} tone={status.telegram.enabled ? "green" : "amber"} />
            <StatusBadge label={status.liveAlertWorker.enabled ? "Worker active" : "Worker disabled"} tone={status.liveAlertWorker.enabled ? "green" : "slate"} />
            <StatusBadge label={status.quickNodeWalletTracking.rpc.online ? "QuickNode RPC online" : "QuickNode wallet tracking offline"} tone={status.quickNodeWalletTracking.rpc.online ? "green" : "slate"} />
            <StatusBadge label={status.quickNodeWalletTracking.websocket.connected ? `Wallet WSS ${status.quickNodeWalletTracking.websocket.activeSubscriptions}` : "Wallet WSS disconnected"} tone={status.quickNodeWalletTracking.websocket.connected ? "green" : "slate"} />
          </div>
        </div>
      </section>

      <div className="grid gap-4 md:grid-cols-4">
        <GlassCard>
          <div className="flex items-center justify-between">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Avg Telegram</p>
            <RadioTower className="h-4 w-4 text-cyan-200" />
          </div>
          <p className="mt-3 font-mono text-2xl font-semibold text-white">{latency.averageTelegramSendLatency}ms</p>
        </GlassCard>
        <GlassCard>
          <div className="flex items-center justify-between">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-500">P50 to Telegram</p>
            <Timer className="h-4 w-4 text-emerald-200" />
          </div>
          <p className="mt-3 font-mono text-2xl font-semibold text-white">{latency.p50TotalTimeToTelegram}ms</p>
        </GlassCard>
        <GlassCard>
          <div className="flex items-center justify-between">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-500">P95 to Telegram</p>
            <Zap className="h-4 w-4 text-amber-200" />
          </div>
          <p className="mt-3 font-mono text-2xl font-semibold text-white">{latency.p95TotalTimeToTelegram}ms</p>
        </GlassCard>
        <GlassCard>
          <div className="flex items-center justify-between">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Failures / retries</p>
            <Activity className="h-4 w-4 text-red-200" />
          </div>
          <p className="mt-3 font-mono text-2xl font-semibold text-white">{latency.failureCount} / {latency.retryCount}</p>
        </GlassCard>
      </div>

      <GlassCard>
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.24em] text-cyan-200/70">Signal stream</p>
            <h2 className="mt-2 text-xl font-semibold text-white">Real meme coin alert history</h2>
          </div>
          <StatusBadge label="Personal alerts only · Not financial advice" tone="amber" />
        </div>
        <LiveAlertsTable alerts={alerts} />
      </GlassCard>
    </div>
  );
}
