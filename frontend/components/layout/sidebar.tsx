"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, Bot, BrainCircuit, Bug, Coins, FlaskConical, RadioTower, Radar, Settings, ShieldAlert, TrendingDown, TrendingUp, WalletCards } from "lucide-react";
import { cn } from "@/lib/utils/cn";

const navItems = [
  { href: "/portfolio", label: "Portfolio", icon: Bot },
  { href: "/wallets", label: "Smart Wallets", icon: WalletCards },
  { href: "/coins", label: "Coins", icon: Coins },
  { href: "/live-alerts", label: "Live Alerts", icon: RadioTower },
  { href: "/buy-signals", label: "Buy Signals", icon: TrendingUp },
  { href: "/decision-debugger", label: "Decision Debugger", icon: Bug },
  { href: "/paper-trades", label: "Paper Trades", icon: FlaskConical },
  { href: "/learning", label: "Learning", icon: BrainCircuit },
  { href: "/narratives", label: "Narratives", icon: Radar },
  { href: "/sell-signals", label: "Sell Signals", icon: TrendingDown },
  { href: "/settings", label: "Settings", icon: Settings }
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="sticky top-0 hidden h-screen w-72 shrink-0 border-r border-cyan-300/10 bg-black/70 p-4 backdrop-blur-xl lg:block">
      <div className="rounded-2xl border border-cyan-300/20 bg-slate-950/80 p-4 shadow-[inset_0_0_30px_rgba(8,145,178,0.12)]">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-cyan-300 text-slate-950 shadow-[0_0_30px_rgba(34,211,238,0.4)]">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-semibold text-white">TradingBot</p>
            <p className="text-xs text-cyan-100/70">Portfolio command center</p>
          </div>
        </div>
      </div>

      <nav className="mt-6 space-y-2">
        {navItems.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center justify-between rounded-xl px-3 py-3 text-sm font-medium text-slate-300 transition hover:bg-cyan-300/10 hover:text-white",
                active && "border border-cyan-300/20 bg-cyan-300/15 text-cyan-100 shadow-glow"
              )}
            >
              <span className="flex items-center gap-3">
                <item.icon className="h-4 w-4" />
                {item.label}
              </span>
              {active ? <span className="h-2 w-2 rounded-full bg-cyan-300 shadow-[0_0_18px_rgba(34,211,238,0.9)]" /> : null}
            </Link>
          );
        })}
      </nav>

      <div className="absolute bottom-4 left-4 right-4 space-y-3 rounded-2xl border border-cyan-300/10 bg-slate-950/80 p-4">
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-400">DEX Screener</span>
          <span className="inline-flex items-center gap-1 font-semibold text-emerald-200"><Activity className="h-3 w-3" /> Online</span>
        </div>
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-400">Telegram</span>
          <span className="font-semibold text-cyan-200">Alerts ready</span>
        </div>
        <div className="border-t border-cyan-300/10 pt-3">
          <p className="text-xs leading-5 text-amber-100/70">No wallet keys, seed phrases, or trade execution connected.</p>
        </div>
      </div>
    </aside>
  );
}
