import { ExternalLink } from "lucide-react";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatCurrency } from "@/lib/utils/format";
import { AlertLatencyBadge } from "./AlertLatencyBadge";
import { SignalScoreBadge } from "./SignalScoreBadge";

export type LiveAlertRow = {
  id: string;
  alertType: string;
  signalScore: number;
  recommendation: string;
  status: string;
  sentAt?: string | null;
  createdAt: string;
  token: { symbol: string; name: string; tokenAddress: string };
  pair: {
    pairAddress: string;
    priceUsd?: string | number | null;
    liquidityUsd?: string | number | null;
    marketCap?: string | number | null;
    volume5m?: string | number | null;
    volume1h?: string | number | null;
    dexScreenerUrl?: string | null;
  };
  metric?: { totalToTelegramMs: number } | null;
};

function toNumber(value: string | number | null | undefined) {
  if (value === null || value === undefined) return 0;
  return Number(value);
}

function formatDateTime(value: string) {
  const timestamp = new Date(value).getTime();
  if (Number.isNaN(timestamp)) return "N/A";
  return new Date(timestamp).toISOString().replace("T", " ").slice(0, 16);
}

export function LiveAlertsTable({ alerts }: { alerts: LiveAlertRow[] }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-cyan-300/10">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1120px] text-left text-sm">
          <thead className="bg-slate-950 text-xs uppercase tracking-[0.18em] text-slate-500">
            <tr>
              <th className="px-4 py-4">Token</th>
              <th className="px-4 py-4">Signal</th>
              <th className="px-4 py-4">Price</th>
              <th className="px-4 py-4">Liquidity</th>
              <th className="px-4 py-4">Market Cap</th>
              <th className="px-4 py-4">Vol 5m</th>
              <th className="px-4 py-4">Vol 1h</th>
              <th className="px-4 py-4">Alert Time</th>
              <th className="px-4 py-4">Telegram</th>
              <th className="px-4 py-4">Latency</th>
              <th className="px-4 py-4">Dex</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-cyan-300/10">
            {alerts.map((alert) => (
              <tr key={alert.id} className="bg-black/25 transition hover:bg-cyan-300/5">
                <td className="px-4 py-4">
                  <p className="font-semibold text-white">${alert.token.symbol}</p>
                  <p className="text-xs text-slate-500">{alert.token.name}</p>
                </td>
                <td className="px-4 py-4">
                  <div className="flex flex-col gap-2">
                    <SignalScoreBadge score={alert.signalScore} />
                    <span className="text-xs text-cyan-100">{alert.recommendation}</span>
                  </div>
                </td>
                <td className="px-4 py-4 font-mono text-slate-300">{formatCurrency(toNumber(alert.pair.priceUsd), 8)}</td>
                <td className="px-4 py-4 font-mono text-slate-300">{formatCurrency(toNumber(alert.pair.liquidityUsd))}</td>
                <td className="px-4 py-4 font-mono text-slate-300">{formatCurrency(toNumber(alert.pair.marketCap))}</td>
                <td className="px-4 py-4 font-mono text-slate-300">{formatCurrency(toNumber(alert.pair.volume5m))}</td>
                <td className="px-4 py-4 font-mono text-slate-300">{formatCurrency(toNumber(alert.pair.volume1h))}</td>
                <td className="px-4 py-4 text-xs text-slate-400">{formatDateTime(alert.createdAt)}</td>
                <td className="px-4 py-4"><StatusBadge label={alert.status} tone={alert.status === "sent" ? "green" : "red"} /></td>
                <td className="px-4 py-4"><AlertLatencyBadge latencyMs={alert.metric?.totalToTelegramMs ?? 0} /></td>
                <td className="px-4 py-4">
                  {alert.pair.dexScreenerUrl ? (
                    <a href={alert.pair.dexScreenerUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-cyan-200 hover:text-cyan-100">
                      Open <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : "N/A"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {alerts.length === 0 ? (
        <div className="p-8 text-center text-sm text-slate-400">
          No live signal alerts stored yet. Run a controlled pipeline test or enable the live alert worker when you are ready.
        </div>
      ) : null}
    </div>
  );
}
