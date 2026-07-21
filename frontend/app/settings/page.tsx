import { SettingsForm } from "@/components/settings/settings-form";
import { GlassCard } from "@/components/ui/glass-card";
import { StatusBadge } from "@/components/ui/status-badge";
import { api } from "@/lib/api/client";

export default async function SettingsPage() {
  const [settings, status] = await Promise.all([
    api.settings(),
    api.liveStatus()
  ]);
  const quickNode = status.quickNodeWalletTracking;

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
          <StatusBadge label={quickNode.rpc.online ? "QuickNode RPC online" : "QuickNode RPC offline"} tone={quickNode.rpc.online ? "green" : "slate"} />
          <StatusBadge label={quickNode.websocket.connected ? `QuickNode WSS connected (${quickNode.websocket.activeSubscriptions})` : "QuickNode WSS disconnected"} tone={quickNode.websocket.connected ? "green" : "slate"} />
          <StatusBadge label={quickNode.pollingFallback.active ? `Wallet polling ${quickNode.pollingFallback.intervalMs}ms` : "Wallet polling inactive"} tone={quickNode.pollingFallback.active ? "amber" : "slate"} />
          <StatusBadge label={status.dexScreener.restHealthy ? "DEX Screener public API connected" : "DEX Screener unavailable"} tone={status.dexScreener.restHealthy ? "cyan" : "slate"} />
          <StatusBadge label={status.neon.connected ? "Neon connected" : "Neon offline"} tone={status.neon.connected ? "green" : "slate"} />
          <StatusBadge label={status.telegram.enabled ? "Telegram alerts enabled" : "Telegram alerts disabled"} tone={status.telegram.enabled ? "green" : "amber"} />
          <StatusBadge label="Birdeye not connected" tone="slate" />
          <StatusBadge label="Jupiter not connected" tone="slate" />
          <StatusBadge label="Phantom disabled" tone="amber" />
        </div>
      </GlassCard>

      <SettingsForm settings={settings} />
    </div>
  );
}
