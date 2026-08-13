import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import { ConfidenceMeter } from "@/components/ui/confidence-meter";
import { WalletStatusBadge } from "@/components/ui/status-badge";
import { api } from "@/lib/api/client";
import { formatCurrency, shortAddress } from "@/lib/utils/format";
import type { Wallet } from "@shared/types";

type WalletEventRow = {
  id: string;
  eventType: string;
  tokenMint?: string | null;
  tokenSymbol?: string | null;
  tokenName?: string | null;
  amount?: number | null;
  valueUsd?: number | null;
  parserConfidence: number;
  dexScreenerUrl?: string | null;
  eventTime?: string | null;
};

type WalletHoldingRow = {
  id: string;
  tokenMint: string;
  tokenSymbol?: string | null;
  tokenName?: string | null;
  uiAmount?: number | null;
  priceUsd?: number | null;
  valueUsd?: number | null;
};

type WalletTransactionRow = {
  id: string;
  signature: string;
  status: string;
  blockTime?: string | null;
};

type WalletDetailResponse = {
  wallet?: Wallet;
  recentEvents?: WalletEventRow[];
  currentHoldings?: WalletHoldingRow[];
  recentTransactions?: WalletTransactionRow[];
};

function displayDate(value?: string | null) {
  if (!value) return "N/A";
  const timestamp = new Date(value).getTime();
  if (Number.isNaN(timestamp)) return "N/A";
  return new Date(timestamp).toISOString().replace("T", " ").slice(0, 16);
}

function metric(value: number | null | undefined, suffix = "") {
  if (value === null || value === undefined || Number.isNaN(value) || value === 0) return "N/A";
  return `${value}${suffix}`;
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-cyan-300/10 bg-slate-950/60 p-4">
      <p className="text-xs uppercase tracking-[0.18em] text-slate-500">{label}</p>
      <div className="mt-2 text-sm font-semibold text-white">{value}</div>
    </div>
  );
}

export default async function WalletDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const detail = (await api.wallet(id)) as unknown as WalletDetailResponse;
  if (!detail?.wallet) notFound();

  const wallet = detail.wallet;
  const events = detail.recentEvents ?? [];
  const holdings = detail.currentHoldings ?? [];
  const transactions = detail.recentTransactions ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <Link href="/wallets" className="inline-flex items-center gap-2 rounded-xl border border-cyan-300/10 bg-black/35 px-3 py-2 text-sm font-semibold text-slate-300 transition hover:border-cyan-300/25 hover:text-cyan-100">
        <ArrowLeft className="h-4 w-4" />
        Back to wallets
      </Link>

      <GlassCard>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <WalletStatusBadge status={wallet.status} />
            <h2 className="mt-4 truncate text-3xl font-semibold text-white">{wallet.name}</h2>
            <p className="mt-2 font-mono text-sm text-slate-400">{shortAddress(wallet.address)}</p>
            <p className="mt-4 max-w-3xl text-sm text-slate-300">
              Public wallet tracking only. The Solana read provider observes public activity; this app does not store private keys, sign transactions, or execute trades.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <a href={`https://solscan.io/account/${wallet.address}`} target="_blank" rel="noreferrer" className="inline-flex items-center justify-center gap-2 rounded-xl border border-cyan-300/15 bg-cyan-400/10 px-3 py-2 text-sm font-semibold text-cyan-100 transition hover:bg-cyan-400/20">
              <ExternalLink className="h-4 w-4" />
              Solscan wallet
            </a>
          </div>
        </div>
      </GlassCard>

      <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <Stat label="SOL Balance" value={<span className="font-mono">{wallet.solBalance === null || wallet.solBalance === undefined ? "N/A" : wallet.solBalance.toFixed(4)}</span>} />
        <Stat label="Token Holdings" value={holdings.length || "N/A"} />
        <Stat label="Total Trades" value={wallet.totalTrades || "N/A"} />
        <Stat label="Last Activity" value={displayDate(wallet.lastSeenAt ?? wallet.lastTradeAt)} />
        <Stat label="Win Rate" value={metric(wallet.winRate, "%")} />
        <Stat label="Average ROI" value={metric(wallet.averageRoi, "%")} />
        <Stat label="Risk Score" value={wallet.riskScore ? `${wallet.riskScore}/100` : "N/A"} />
        <Stat label="Confidence" value={<ConfidenceMeter value={wallet.confidenceScore} />} />
      </section>

      <section className="grid gap-5 xl:grid-cols-2">
        <GlassCard>
          <h2 className="text-xl font-semibold text-white">Current token holdings</h2>
          <div className="mt-4 space-y-2">
            {holdings.length === 0 ? <p className="text-sm text-slate-400">No token holdings stored yet. Run a snapshot or backfill after a Solana read provider is configured.</p> : null}
            {holdings.slice(0, 12).map((holding) => (
              <div key={holding.id} className="flex items-center justify-between gap-3 rounded-xl border border-cyan-300/10 bg-slate-950/60 p-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-white">{holding.tokenSymbol ?? "Unknown token"}</p>
                  <p className="font-mono text-xs text-slate-500">{shortAddress(holding.tokenMint)}</p>
                </div>
                <div className="text-right">
                  <p className="font-mono text-sm text-slate-300">{holding.uiAmount ?? "N/A"}</p>
                  <p className="font-mono text-xs text-slate-500">{holding.valueUsd ? formatCurrency(holding.valueUsd, 2) : "N/A"}</p>
                </div>
              </div>
            ))}
          </div>
        </GlassCard>

        <GlassCard>
          <h2 className="text-xl font-semibold text-white">Detected wallet events</h2>
          <div className="mt-4 space-y-2">
            {events.length === 0 ? <p className="text-sm text-slate-400">No parsed events yet. Backfill or wait for a live wallet event.</p> : null}
            {events.slice(0, 12).map((event) => (
              <div key={event.id} className="rounded-xl border border-cyan-300/10 bg-slate-950/60 p-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="font-semibold text-white">{event.eventType}</p>
                  <p className="font-mono text-xs text-slate-500">{displayDate(event.eventTime)}</p>
                </div>
                <p className="mt-1 text-sm text-slate-400">{event.tokenSymbol ?? event.tokenName ?? shortAddress(event.tokenMint ?? "Unknown")}</p>
                <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-500">
                  <span>Parser: {event.parserConfidence}/100</span>
                  <span>Value: {event.valueUsd ? formatCurrency(event.valueUsd, 2) : "N/A"}</span>
                  {event.dexScreenerUrl ? <a href={event.dexScreenerUrl} target="_blank" rel="noreferrer" className="text-cyan-200">Dex Screener</a> : null}
                </div>
              </div>
            ))}
          </div>
        </GlassCard>
      </section>

      <GlassCard>
        <h2 className="text-xl font-semibold text-white">Recent transactions</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="text-xs uppercase tracking-[0.18em] text-slate-500">
              <tr>
                <th className="px-3 py-2">Signature</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Time</th>
                <th className="px-3 py-2">Solscan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-cyan-300/10">
              {transactions.length === 0 ? (
                <tr><td colSpan={4} className="px-3 py-6 text-center text-slate-400">No raw tracked transactions stored yet.</td></tr>
              ) : transactions.slice(0, 20).map((transaction) => (
                <tr key={transaction.id} className="bg-black/20">
                  <td className="px-3 py-3 font-mono text-slate-300">{shortAddress(transaction.signature)}</td>
                  <td className="px-3 py-3 text-slate-300">{transaction.status}</td>
                  <td className="px-3 py-3 text-slate-400">{displayDate(transaction.blockTime)}</td>
                  <td className="px-3 py-3"><a href={`https://solscan.io/tx/${transaction.signature}`} target="_blank" rel="noreferrer" className="text-cyan-200">Open</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </GlassCard>
    </div>
  );
}
