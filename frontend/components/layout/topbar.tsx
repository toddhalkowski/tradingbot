"use client";

import { useEffect, useState } from "react";
import { Activity, Bell, Clock3, Command, Radio, Search, Wifi } from "lucide-react";
import Link from "next/link";
import { useSystemState } from "@/components/system/use-system-state";

const mobileLinks = [
  { href: "/portfolio", label: "Portfolio" },
  { href: "/paper-trades", label: "Trades" },
  { href: "/wallets", label: "Wallet Intel" },
  { href: "/narratives", label: "Narratives" },
  { href: "/coins", label: "Scanner" },
  { href: "/buy-signals", label: "Signals" },
  { href: "/learning", label: "Learning" },
  { href: "/settings", label: "Settings" }
];

function LiveClock() {
  const [time, setTime] = useState<Date | null>(null);

  useEffect(() => {
    setTime(new Date());
    const timer = setInterval(() => setTime(new Date()), 1_000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="hidden items-center gap-2 border-l border-white/[0.06] pl-4 font-mono text-[11px] text-slate-400 md:flex">
      <Clock3 className="h-3.5 w-3.5 text-cyan-300/70" />
      <span>{time ? time.toLocaleTimeString([], { hour12: false }) : "--:--:--"}</span>
      <span className="text-slate-700">/</span>
      <span>{time ? time.toLocaleDateString([], { month: "short", day: "2-digit" }).toUpperCase() : "--- --"}</span>
    </div>
  );
}

export function Topbar() {
  const { state, online } = useSystemState();
  const activeNode = state === "learning" ? 3 : state === "evaluating" ? 2 : 1;
  return (
    <header className="command-panel sticky top-0 z-40 mb-4 border-b border-emerald-300/[0.08] bg-[#03070a]/94 px-4 py-3 shadow-[0_18px_70px_rgba(0,0,0,0.35)] backdrop-blur-2xl md:px-5">
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="hud-corners hidden h-9 w-9 place-items-center border border-emerald-300/20 bg-emerald-300/[0.06] text-emerald-200 sm:grid">
            <Command className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <p className="truncate text-[10px] font-semibold uppercase tracking-[0.26em] text-emerald-200/55">Autonomous intelligence terminal</p>
              <span className="live-dot h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
            </div>
            <h1 className="truncate text-sm font-semibold tracking-tight text-slate-100 sm:text-base">Solana Operations Command</h1>
          </div>
          <LiveClock />
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden items-center gap-3 rounded-lg border border-white/[0.06] bg-black/30 px-3 py-2 xl:flex">
            <Wifi className="h-3.5 w-3.5 text-emerald-300" />
            <div>
              <p className="text-[9px] uppercase tracking-[0.18em] text-slate-600">Connection</p>
              <p className="text-[11px] font-medium text-emerald-200">Nominal · 42ms</p>
            </div>
          </div>
          <div className="hidden items-center gap-2 rounded-lg border border-white/[0.06] bg-black/30 px-3 py-2 lg:flex">
            <Radio className="h-3.5 w-3.5 text-violet-300" />
            <span className="text-[11px] font-medium text-slate-300">Solana Mainnet</span>
          </div>
          <div className="hidden h-9 items-center gap-2 rounded-lg border border-white/[0.06] bg-black/30 px-3 text-slate-500 2xl:flex">
            <Search className="h-3.5 w-3.5" />
            <span className="text-xs">Search intelligence</span>
            <kbd className="ml-3 rounded border border-white/10 bg-white/[0.03] px-1.5 py-0.5 font-mono text-[9px] text-slate-600">⌘ K</kbd>
          </div>
          <Link href="/notifications" aria-label="Notifications" className="relative grid h-9 w-9 place-items-center rounded-lg border border-white/[0.06] bg-black/30 text-slate-400 transition hover:border-cyan-300/20 hover:bg-cyan-300/[0.06] hover:text-cyan-100">
            <Bell className="h-4 w-4" />
            <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-emerald-300 shadow-[0_0_10px_rgba(0,240,122,0.8)]" />
          </Link>
          <Link href="/live-alerts" className="hud-corners inline-flex h-9 items-center gap-2 border border-emerald-300/15 bg-emerald-400/[0.07] px-3 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-400/[0.12]">
            <Activity className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Live feed</span>
          </Link>
        </div>
      </div>

      <div className="data-flow-header mt-3 hidden h-7 items-center border-t border-white/[0.05] pt-2 lg:flex">
        {["SOLANA", "MARKET", "ARES CORE", "RAILWAY", "TELEGRAM"].map((node, index) => (
          <div key={node} className="contents">
            <div className={`data-flow-header__node ${index === activeNode ? "is-active" : ""} ${!online ? "is-offline" : ""}`}>
              <span className="data-flow-header__dot" />
              {node}
            </div>
            {index < 4 ? <span className={`data-flow-header__link ${online ? "is-live" : ""}`}><i /></span> : null}
          </div>
        ))}
      </div>

      <nav className="mt-3 flex gap-2 overflow-x-auto border-t border-white/[0.05] pt-3 lg:hidden">
        {mobileLinks.map((link) => (
          <Link key={link.href} href={link.href} className="shrink-0 rounded-lg border border-white/[0.06] bg-white/[0.025] px-3 py-2 text-[11px] font-semibold text-slate-400 transition hover:border-cyan-300/20 hover:text-cyan-100">
            {link.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
