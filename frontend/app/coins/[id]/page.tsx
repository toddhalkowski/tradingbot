import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { CoinRiskBadge } from "@/components/coins/CoinRiskBadge";
import { CoinSignalBadge } from "@/components/coins/CoinSignalBadge";
import { CopyContractButton } from "@/components/coins/CopyContractButton";
import { api } from "@/lib/api/client";
import { compactUsd } from "@/lib/utils/compact-usd";
import { formatPercent, shortAddress } from "@/lib/utils/format";

type CoinExtras = {
  fdv?: number | null;
  imageUrl?: string | null;
};

function pairDateLabel(pairCreatedAt?: string) {
  if (!pairCreatedAt) return "N/A";
  const timestamp = new Date(pairCreatedAt).getTime();
  if (Number.isNaN(timestamp)) return "N/A";
  return new Date(timestamp).toISOString().slice(0, 10);
}

function InfoTile({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-cyan-300/10 bg-slate-950/60 p-4">
      <p className="text-xs uppercase tracking-[0.18em] text-slate-500">{label}</p>
      <div className="mt-2 min-w-0 text-sm font-semibold text-white">{value}</div>
    </div>
  );
}

export default async function CoinDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const detail = await api.coin(id);
  if (!detail?.coin) notFound();

  const coin = detail.coin;
  const extras = coin as typeof coin & CoinExtras;
  const initials = (coin.symbol || coin.name || "?").slice(0, 2).toUpperCase();

  return (
    <main className="mx-auto max-w-5xl space-y-4">
      <Link
        href="/coins"
        className="inline-flex items-center gap-2 rounded-xl border border-cyan-300/10 bg-black/35 px-3 py-2 text-sm font-semibold text-slate-300 transition hover:border-cyan-300/25 hover:text-cyan-100"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to coins
      </Link>

      <section className="rounded-3xl border border-cyan-300/10 bg-black/45 p-4 md:p-6">
        <div className="flex flex-col gap-5 md:flex-row md:items-start md:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            {extras.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={extras.imageUrl} alt="" className="h-12 w-12 rounded-full border border-cyan-300/15 object-cover" />
            ) : (
              <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full border border-cyan-300/15 bg-cyan-400/10 font-mono text-sm font-bold text-cyan-100">
                {initials}
              </div>
            )}

            <div className="min-w-0">
              <p className="text-xs uppercase tracking-[0.22em] text-cyan-200/70">Token detail</p>
              <h1 className="mt-2 truncate text-2xl font-semibold text-white md:text-3xl">
                {coin.name} <span className="text-slate-500">${coin.symbol}</span>
              </h1>
              <p className="mt-2 font-mono text-xs text-slate-500">{shortAddress(coin.contractAddress)}</p>
            </div>
          </div>

          <div className="rounded-2xl border border-cyan-300/10 bg-slate-950/70 p-4 md:text-right">
            <p className="text-xs uppercase tracking-[0.18em] text-slate-500">Current price</p>
            <p className="mt-2 font-mono text-2xl font-semibold text-white">{compactUsd(coin.price, 8)}</p>
            <p className={coin.change24h >= 0 ? "mt-1 font-mono text-sm font-semibold text-emerald-300" : "mt-1 font-mono text-sm font-semibold text-red-300"}>
              {formatPercent(coin.change24h)} 24h
            </p>
          </div>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <InfoTile label="Liquidity" value={<span className="font-mono">{compactUsd(coin.liquidity)}</span>} />
        <InfoTile label="Market Cap" value={<span className="font-mono">{compactUsd(coin.marketCap)}</span>} />
        <InfoTile label="FDV" value={<span className="font-mono">{compactUsd(extras.fdv)}</span>} />
        <InfoTile label="Volume 24h" value={<span className="font-mono">{compactUsd(coin.volume24h)}</span>} />
        <InfoTile label="Pair Created" value={<span className="font-mono">{pairDateLabel(coin.pairCreatedAt)}</span>} />
        <InfoTile label="DEX" value={<span className="uppercase">{coin.dexId ?? "N/A"}</span>} />
        <InfoTile label="Signal Score" value={<CoinSignalBadge score={coin.smartWalletCount} />} />
        <InfoTile label="Risk Level" value={<CoinRiskBadge risk={coin.riskLevel} />} />
      </section>

      <section className="rounded-3xl border border-cyan-300/10 bg-black/45 p-4 md:p-6">
        <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Contract address</p>
        <div className="mt-3 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <code className="min-w-0 overflow-hidden rounded-2xl border border-cyan-300/10 bg-slate-950/70 px-3 py-3 font-mono text-xs text-slate-300">
            <span className="block truncate md:hidden">{coin.contractAddress}</span>
            <span className="hidden break-all md:block">{coin.contractAddress}</span>
          </code>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <CopyContractButton address={coin.contractAddress} />
            {coin.dexUrl ? (
              <a
                href={coin.dexUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-cyan-300/15 bg-cyan-400/10 px-3 py-2 text-sm font-semibold text-cyan-100 transition hover:bg-cyan-400/20"
              >
                <ExternalLink className="h-4 w-4" />
                Open Dex Screener
              </a>
            ) : null}
          </div>
        </div>
      </section>
    </main>
  );
}
