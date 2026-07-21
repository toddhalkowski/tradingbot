"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ExternalLink, Plus } from "lucide-react";
import type { Wallet } from "@shared/types";
import { ConfidenceMeter } from "@/components/ui/confidence-meter";
import { StatusBadge, WalletStatusBadge } from "@/components/ui/status-badge";
import { shortAddress } from "@/lib/utils/format";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

function displayMetric(value: number | null | undefined, suffix = "") {
  if (value === null || value === undefined || Number.isNaN(value) || value === 0) return "N/A";
  return `${value}${suffix}`;
}

function displayDate(value?: string | null) {
  if (!value) return "N/A";
  const timestamp = new Date(value).getTime();
  if (Number.isNaN(timestamp)) return "N/A";
  return new Date(timestamp).toISOString().replace("T", " ").slice(0, 16);
}

export function WalletTable({ wallets }: { wallets: Wallet[] }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [formOpen, setFormOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", address: "", label: "smart-wallet", notes: "" });

  const filtered = useMemo(() => {
    return wallets.filter((wallet) => {
      const matchesQuery =
        wallet.name.toLowerCase().includes(query.toLowerCase()) ||
        wallet.address.toLowerCase().includes(query.toLowerCase());
      const normalizedStatus = wallet.trackingStatus ?? wallet.status;
      const matchesStatus = status === "all" || normalizedStatus === status || wallet.status === status;
      return matchesQuery && matchesStatus;
    });
  }, [query, status, wallets]);

  async function submitWallet(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setMessage(null);
    try {
      const response = await fetch(`${API_URL}/api/wallets`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(form)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Could not add wallet.");
      setMessage("Wallet saved as a candidate. It will only be live-tracked if it qualifies for the active top 20 or you pin it.");
      setForm({ name: "", address: "", label: "smart-wallet", notes: "" });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not add wallet.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-1 flex-col gap-3 md:flex-row">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search wallet name or address"
            className="w-full rounded-xl border border-cyan-300/10 bg-slate-950/80 px-4 py-3 text-sm text-white outline-none ring-cyan-300/40 placeholder:text-slate-500 focus:ring-2"
          />
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className="rounded-xl border border-cyan-300/10 bg-slate-950/80 px-4 py-3 text-sm text-white outline-none ring-cyan-300/40 focus:ring-2"
          >
            <option value="all">All statuses</option>
            <option value="ACTIVE_TOP">Top 20</option>
            <option value="LEARNING_ACTIVE">Learning active</option>
            <option value="NEEDS_MORE_DATA">Needs more data</option>
            <option value="MANUAL_PINNED">Pinned</option>
            <option value="CANDIDATE">Candidate</option>
            <option value="PAUSED">Paused</option>
            <option value="BLACKLISTED">Blacklisted</option>
            <option value="Tracking">Mock tracking</option>
          </select>
        </div>
        <button
          type="button"
          onClick={() => setFormOpen((value) => !value)}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-300 px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-cyan-200"
        >
          <Plus className="h-4 w-4" />
          Add wallet
        </button>
      </div>

      {formOpen ? (
        <form onSubmit={submitWallet} className="rounded-2xl border border-cyan-300/10 bg-slate-950/60 p-4">
          <p className="text-sm font-semibold text-white">Track a public Solana wallet</p>
          <p className="mt-1 text-xs text-slate-500">Public addresses only. Do not enter private keys, seed phrases, or wallet credentials.</p>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Wallet name" className="rounded-xl border border-cyan-300/10 bg-black/50 px-3 py-2 text-sm text-white outline-none" />
            <input required value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} placeholder="Public Solana address" className="rounded-xl border border-cyan-300/10 bg-black/50 px-3 py-2 font-mono text-sm text-white outline-none" />
            <input value={form.label} onChange={(event) => setForm({ ...form, label: event.target.value })} placeholder="Label" className="rounded-xl border border-cyan-300/10 bg-black/50 px-3 py-2 text-sm text-white outline-none" />
            <input value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="Notes" className="rounded-xl border border-cyan-300/10 bg-black/50 px-3 py-2 text-sm text-white outline-none" />
          </div>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
            <button disabled={submitting} className="rounded-xl bg-emerald-300 px-4 py-2 text-sm font-semibold text-slate-950 disabled:cursor-not-allowed disabled:opacity-60">
              {submitting ? "Saving..." : "Save wallet"}
            </button>
            {message ? <p className="text-sm text-slate-400">{message}</p> : null}
          </div>
        </form>
      ) : null}

      <div className="overflow-hidden rounded-2xl border border-cyan-300/10">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1320px] text-left text-sm">
            <thead className="bg-slate-950/80 text-xs uppercase tracking-[0.18em] text-slate-500">
              <tr>
                <th className="px-4 py-4">Rank</th>
                <th className="px-4 py-4">Wallet</th>
                <th className="px-4 py-4">Address</th>
                <th className="px-4 py-4">Score</th>
                <th className="px-4 py-4">Label</th>
                <th className="px-4 py-4">Tracking</th>
                <th className="px-4 py-4">SOL</th>
                <th className="px-4 py-4">Holdings</th>
                <th className="px-4 py-4">Meme Trades</th>
                <th className="px-4 py-4">Last Activity</th>
                <th className="px-4 py-4">Parser Confidence</th>
                <th className="px-4 py-4">Win Rate</th>
                <th className="px-4 py-4">Avg ROI</th>
                <th className="px-4 py-4">Est. P/L</th>
                <th className="px-4 py-4">Risk</th>
                <th className="px-4 py-4">Rejection</th>
                <th className="px-4 py-4">Solscan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-cyan-300/10">
              {filtered.map((wallet) => (
                <tr key={wallet.id} className="bg-slate-950/35 transition hover:bg-cyan-300/5">
                  <td className="px-4 py-4 font-mono text-slate-300">{wallet.rank ? `#${wallet.rank}` : "N/A"}</td>
                  <td className="px-4 py-4">
                    <Link href={`/wallets/${wallet.id}`} className="font-semibold text-cyan-100 hover:text-cyan-200">
                      {wallet.name}
                    </Link>
                    <p className="mt-1 text-xs text-slate-500">{wallet.label ?? "smart-wallet"}</p>
                  </td>
                  <td className="px-4 py-4 font-mono text-slate-400">{shortAddress(wallet.address)}</td>
                  <td className="px-4 py-4 font-mono text-white">{wallet.walletScore ?? 0}/100</td>
                  <td className="px-4 py-4"><StatusBadge label={wallet.rankingLabel ?? "WATCHLIST"} tone={wallet.rankingLabel === "NEEDS_MORE_DATA" ? "amber" : (wallet.walletScore ?? 0) >= 80 ? "green" : (wallet.walletScore ?? 0) >= 60 ? "cyan" : "slate"} /></td>
                  <td className="px-4 py-4">
                    <div className="flex flex-col gap-1">
                      <WalletStatusBadge status={wallet.status} />
                      <span className="text-xs text-slate-500">{wallet.trackingStatus ?? "CANDIDATE"}</span>
                    </div>
                  </td>
                  <td className="px-4 py-4 font-mono text-slate-300">{wallet.solBalance === null || wallet.solBalance === undefined ? "N/A" : wallet.solBalance.toFixed(4)}</td>
                  <td className="px-4 py-4 text-slate-300">{wallet.currentHoldings ?? "N/A"}</td>
                  <td className="px-4 py-4 text-slate-300">{wallet.memeTradeCount || wallet.totalTrades || "N/A"}</td>
                  <td className="px-4 py-4 text-xs text-slate-400">{displayDate(wallet.lastSeenAt ?? wallet.lastTradeAt)}</td>
                  <td className="px-4 py-4 text-slate-300">{wallet.parserConfidenceAvg ?? wallet.confidenceScore ?? "N/A"}</td>
                  <td className="px-4 py-4 text-white">{displayMetric(wallet.estimatedWinRate ?? wallet.winRate, "%")}</td>
                  <td className="px-4 py-4 text-emerald-200">{displayMetric(wallet.estimatedAverageRoi ?? wallet.averageRoi, "%")}</td>
                  <td className="px-4 py-4 text-slate-300">{displayMetric((wallet.estimatedRealizedPnl ?? 0) + (wallet.estimatedUnrealizedPnl ?? 0))}</td>
                  <td className="px-4 py-4"><ConfidenceMeter value={wallet.riskScore} /></td>
                  <td className="px-4 py-4 text-xs text-slate-500">{wallet.rejectionReason ?? "N/A"}</td>
                  <td className="px-4 py-4">
                    <a href={`https://solscan.io/account/${wallet.address}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-cyan-200 hover:text-cyan-100">
                      Open <ExternalLink className="h-3 w-3" />
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
