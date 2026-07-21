import { api } from "@/lib/api/client";
import { GlassCard } from "@/components/ui/glass-card";
import { CompactTable } from "@/components/ui/compact-table";
import { StatusBadge } from "@/components/ui/status-badge";

function usd(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(value)) return "N/A";
  return value.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
}

function pct(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(value)) return "N/A";
  return `${value >= 0 ? "+" : ""}${value.toFixed(1)}%`;
}

function price(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(value)) return "N/A";
  if (value < 0.01) return `$${value.toFixed(10)}`;
  return `$${value.toFixed(4)}`;
}

function dateTime(value: string | null | undefined) {
  if (!value) return "N/A";
  return new Date(value).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export default async function PaperTradesPage() {
  const [status, positions, events] = await Promise.all([
    api.paperTradingStatus(),
    api.paperTradingPositions(),
    api.paperTradingEvents()
  ]);
  const summary = status.account;
  const account = summary.account;

  return (
    <main className="space-y-6">
      <section className="rounded-3xl border border-amber-300/20 bg-amber-300/10 p-5 shadow-[0_0_40px_rgba(251,191,36,0.08)]">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.32em] text-amber-200">PAPER MODE</p>
            <h1 className="mt-2 text-3xl font-semibold text-white">Real market-data paper trading</h1>
            <p className="mt-2 max-w-3xl text-sm text-slate-300">
              Simulated buys and sells using live DEX Screener prices. No real funds, private keys, transaction signing, or trade execution are connected.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <StatusBadge label={status.enabled ? "Paper enabled" : "Paper disabled"} tone={status.enabled ? "green" : "amber"} />
            <StatusBadge label={status.realTradingEnabled ? "Real trading on" : "Real trading off"} tone={status.realTradingEnabled ? "red" : "green"} />
            <StatusBadge label={status.paperAutoBuyEnabled ? "Auto paper-buy" : "Manual paper-buy"} tone={status.paperAutoBuyEnabled ? "green" : "amber"} />
          </div>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {[
          ["Paper Account Equity", usd(account.totalEquityUsd)],
          ["Cash Balance", usd(account.cashBalanceUsd)],
          ["Open Position Value", usd(account.openPositionValueUsd)],
          ["Realized P/L", usd(account.realizedPnlUsd)],
          ["Unrealized P/L", usd(account.unrealizedPnlUsd)],
          ["Total P/L", usd(summary.totalPnlUsd)],
          ["Win Rate", pct(summary.winRate)],
          ["Open Positions", String(summary.openPositionCount)]
        ].map(([label, value]) => (
          <GlassCard key={label} className="p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{label}</p>
            <p className="mt-2 text-2xl font-semibold text-white">{value}</p>
          </GlassCard>
        ))}
      </section>

      <GlassCard className="p-0">
        <div className="border-b border-cyan-300/10 p-4">
          <h2 className="text-lg font-semibold text-white">Open paper positions</h2>
          <p className="mt-1 text-sm text-slate-400">Live DEX Screener marks with simulated slippage and fee accounting.</p>
        </div>
        <CompactTable>
          <thead>
            <tr>
              {["Token", "Entry", "Current", "Position", "Remaining", "Unrealized", "Max Gain", "Drawdown", "Status", "Opened"].map((header) => (
                <th key={header} className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">{header}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {positions.open.length === 0 ? (
              <tr><td colSpan={10} className="px-3 py-8 text-center text-sm text-slate-400">No open paper positions yet. BUY_NOW signals will appear here after paper execution.</td></tr>
            ) : positions.open.map((position) => (
              <tr key={position.id} className="border-t border-cyan-300/10 text-sm text-slate-200">
                <td className="px-3 py-3">
                  <div className="font-semibold text-white">${position.tokenSymbol ?? "N/A"}</div>
                  <div className="max-w-48 truncate text-xs text-slate-500">{position.tokenName ?? position.tokenAddress}</div>
                </td>
                <td className="px-3 py-3 font-mono text-xs">{price(position.entryPriceUsd)}</td>
                <td className="px-3 py-3 font-mono text-xs">{price(position.currentPriceUsd)}</td>
                <td className="px-3 py-3">{usd(position.initialPositionSizeUsd)}</td>
                <td className="px-3 py-3">{pct((position.remainingTokenAmount / Math.max(position.initialTokenAmount, 1)) * 100)}</td>
                <td className={position.unrealizedPnlUsd >= 0 ? "px-3 py-3 text-emerald-300" : "px-3 py-3 text-rose-300"}>{usd(position.unrealizedPnlUsd)} · {pct(position.unrealizedPnlPercent)}</td>
                <td className="px-3 py-3 text-emerald-300">{pct(position.maxGainPercent)}</td>
                <td className="px-3 py-3 text-rose-300">{pct(position.maxDrawdownPercent)}</td>
                <td className="px-3 py-3"><StatusBadge label={position.status} tone={position.status === "OPEN" ? "green" : "amber"} /></td>
                <td className="px-3 py-3 text-xs text-slate-400">{dateTime(position.openedAt)}</td>
              </tr>
            ))}
          </tbody>
        </CompactTable>
      </GlassCard>

      <div className="grid gap-6 xl:grid-cols-2">
        <GlassCard className="p-0">
          <div className="border-b border-cyan-300/10 p-4">
            <h2 className="text-lg font-semibold text-white">Closed paper trades</h2>
          </div>
          <CompactTable>
            <thead>
              <tr>
                {["Token", "Entry", "Exit", "Size", "Realized", "Reason", "Closed"].map((header) => (
                  <th key={header} className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">{header}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {positions.closed.length === 0 ? (
                <tr><td colSpan={7} className="px-3 py-8 text-center text-sm text-slate-400">No closed paper trades yet.</td></tr>
              ) : positions.closed.map((position) => (
                <tr key={position.id} className="border-t border-cyan-300/10 text-sm text-slate-200">
                  <td className="px-3 py-3 font-semibold text-white">${position.tokenSymbol ?? "N/A"}</td>
                  <td className="px-3 py-3 font-mono text-xs">{price(position.entryPriceUsd)}</td>
                  <td className="px-3 py-3 font-mono text-xs">{price(position.currentPriceUsd)}</td>
                  <td className="px-3 py-3">{usd(position.initialPositionSizeUsd)}</td>
                  <td className={position.realizedPnlUsd >= 0 ? "px-3 py-3 text-emerald-300" : "px-3 py-3 text-rose-300"}>{usd(position.realizedPnlUsd)} · {pct(position.realizedPnlPercent)}</td>
                  <td className="px-3 py-3">{position.exitReason ?? position.status}</td>
                  <td className="px-3 py-3 text-xs text-slate-400">{dateTime(position.closedAt)}</td>
                </tr>
              ))}
            </tbody>
          </CompactTable>
        </GlassCard>

        <GlassCard className="p-0">
          <div className="border-b border-cyan-300/10 p-4">
            <h2 className="text-lg font-semibold text-white">Paper event feed</h2>
          </div>
          <div className="divide-y divide-cyan-300/10">
            {events.length === 0 ? (
              <p className="p-6 text-center text-sm text-slate-400">No paper trade events yet.</p>
            ) : events.slice(0, 20).map((event) => (
              <div key={event.id} className="p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="font-semibold text-white">{event.title}</p>
                  <span className="text-xs text-slate-500">{dateTime(event.createdAt)}</span>
                </div>
                <p className="mt-1 text-sm text-slate-400">{event.message}</p>
                <p className="mt-2 text-xs text-slate-500">{event.eventType} · {usd(event.pnlUsd)} · {pct(event.pnlPercent)}</p>
              </div>
            ))}
          </div>
        </GlassCard>
      </div>
    </main>
  );
}
