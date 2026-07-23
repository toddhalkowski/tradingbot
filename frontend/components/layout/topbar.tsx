import { Activity, Search } from "lucide-react";
import Link from "next/link";

const mobileLinks = [
  { href: "/portfolio", label: "Portfolio" },
  { href: "/wallets", label: "Wallets" },
  { href: "/coins", label: "Coins" },
  { href: "/narratives", label: "Narratives" },
  { href: "/live-alerts", label: "Alerts" },
  { href: "/settings", label: "Settings" }
];

export function Topbar() {
  return (
    <header className="mb-6 rounded-2xl border border-cyan-300/10 bg-black/45 p-4 backdrop-blur">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.32em] text-cyan-200/70">Portfolio command center</p>
          <h1 className="mt-1 text-xl font-semibold text-white">Solana Meme Coin Risk Terminal</h1>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2 rounded-xl border border-cyan-300/10 bg-slate-900/80 px-3 py-2 text-sm text-slate-400">
            <Search className="h-4 w-4" />
            <span>Search coins, wallets, signals</span>
          </div>
          <Link href="/live-alerts" className="inline-flex items-center gap-2 rounded-xl bg-emerald-400/10 px-3 py-2 text-sm font-semibold text-emerald-200">
            <Activity className="h-4 w-4" />
            Live signal log
          </Link>
        </div>
      </div>
      <nav className="mt-4 flex gap-2 overflow-x-auto lg:hidden">
        {mobileLinks.map((link) => (
          <Link key={link.href} href={link.href} className="shrink-0 rounded-full border border-cyan-300/10 bg-slate-950/75 px-3 py-2 text-xs font-semibold text-slate-300">
            {link.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
