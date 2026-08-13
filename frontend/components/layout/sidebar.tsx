"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Activity, Bot, BrainCircuit, Bug, ChevronDown, ChevronRight, Coins, DatabaseZap, FlaskConical,
  Gauge, RadioTower, Radar, ScanSearch, Settings, Sparkles, TrendingDown,
  TrendingUp, WalletCards, Zap
} from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { useSystemState, type SystemVisualState } from "@/components/system/use-system-state";

const primaryItems = [
  { href: "/portfolio", label: "Command Center", icon: Gauge },
  { href: "/paper-trades", label: "Trade Activity", icon: FlaskConical },
  { href: "/wallets", label: "Wallet Intelligence", icon: WalletCards },
  { href: "/narratives", label: "Narrative Radar", icon: Radar },
  { href: "/coins", label: "Market Scanner", icon: Coins },
  { href: "/candidate-pool", label: "Candidate Pool", icon: DatabaseZap },
  { href: "/live-alerts", label: "Signal Stream", icon: RadioTower }
];

const toolItems = [
  { href: "/buy-signals", label: "Entry Signals", icon: TrendingUp },
  { href: "/sell-signals", label: "Exit Signals", icon: TrendingDown },
  { href: "/learning", label: "Learning Core", icon: BrainCircuit },
  { href: "/decision-debugger", label: "Decision Trace", icon: Bug },
  { href: "/settings", label: "System Config", icon: Settings }
];

function NavLink({ item, active, compact = false }: {
  item: (typeof primaryItems)[number] | (typeof toolItems)[number];
  active: boolean;
  compact?: boolean;
}) {
  return (
    <Link
      href={item.href}
      className={cn(
        "group relative flex items-center justify-between border-l-2 border-transparent text-[12px] font-medium uppercase tracking-[0.035em] text-slate-500 transition-all duration-200 hover:bg-white/[0.025] hover:text-slate-200",
        compact ? "px-4 py-2.5" : "px-5 py-3.5",
        active && "border-l-emerald-400 bg-gradient-to-r from-emerald-400/[0.12] via-emerald-400/[0.025] to-transparent text-white shadow-[inset_12px_0_28px_rgba(0,240,122,0.035)]"
      )}
    >
      <span className="flex items-center gap-3.5">
        <item.icon className={cn("h-[17px] w-[17px] stroke-[1.5] transition group-hover:text-emerald-300", active ? "text-emerald-300 drop-shadow-[0_0_8px_rgba(0,240,122,0.5)]" : "text-slate-500")} />
        {item.label}
      </span>
      {active ? <ChevronDown className="h-3.5 w-3.5 text-emerald-300" /> : null}
    </Link>
  );
}

const orbState = {
  monitoring: { color: "cyan", label: "Monitoring" },
  evaluating: { color: "green", label: "Evaluating" },
  learning: { color: "violet", label: "Learning" },
  error: { color: "red", label: "System fault" },
  idle: { color: "dim", label: "Awaiting setup" }
} satisfies Record<SystemVisualState, { color: string; label: string }>;

function RadarCore({ state }: { state: SystemVisualState }) {
  const visual = orbState[state];
  return (
    <button
      type="button"
      className={`reactive-orb reactive-orb--${visual.color} relative mx-auto grid h-28 w-28 place-items-center rounded-full outline-none transition-transform hover:scale-[1.035] focus-visible:ring-1 focus-visible:ring-cyan-300/60`}
      title={`${visual.label} · Click to refresh live data`}
      aria-label={`System ${visual.label}. Refresh live dashboard data.`}
      onClick={() => window.dispatchEvent(new CustomEvent("ares:refresh"))}
    >
      <div className="reactive-orb__outer absolute inset-0 rounded-full border" />
      <div className="reactive-orb__ring absolute inset-3 rounded-full border" />
      <div className="reactive-orb__inner absolute inset-6 rounded-full border border-dashed" />
      <div className="reactive-orb__glow absolute inset-0 rounded-full blur-xl" />
      <div className="reactive-orb__beam absolute h-px w-full" />
      <div className="reactive-orb__beam absolute h-full w-px" />
      <div className="reactive-orb__core relative grid h-11 w-11 place-items-center rounded-full border bg-[#03110b]">
        <Bot className="h-5 w-5" />
      </div>
      <span className="reactive-orb__spark absolute right-2 top-5 h-1 w-1 rounded-full" />
      <span className="reactive-orb__spark absolute bottom-3 left-5 h-1 w-1 rounded-full opacity-70" />
      <span className="absolute -bottom-3 font-mono text-[7px] uppercase tracking-[0.18em] opacity-70">{visual.label}</span>
    </button>
  );
}

export function Sidebar() {
  const pathname = usePathname();
  const { state } = useSystemState();
  const [strategyVersion, setStrategyVersion] = useState("Current strategy");
  const toolActive = toolItems.some((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));

  useEffect(() => {
    const apiUrl = "/backend-api";
    let active = true;
    const loadVersion = async () => {
      try {
        const response = await fetch(`${apiUrl}/portfolio?cohort=current`, { cache: "no-store" });
        if (!response.ok) return;
        const payload = await response.json() as { cohort?: { strategyName?: string; strategyVersion?: number | null } };
        if (!active) return;
        setStrategyVersion(payload.cohort?.strategyName || (payload.cohort?.strategyVersion ? `Strategy v${payload.cohort.strategyVersion}` : "Current strategy"));
      } catch {
        // Keep the neutral label if the backend is briefly unavailable.
      }
    };
    void loadVersion();
    const timer = window.setInterval(loadVersion, 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  return (
    <aside className="sticky top-0 hidden h-screen w-[240px] shrink-0 border-r border-emerald-300/[0.09] bg-[#010406]/96 backdrop-blur-2xl lg:flex lg:flex-col">
      <div className="flex h-[82px] items-center gap-3 border-b border-white/[0.045] px-6">
        <div className="relative grid h-10 w-10 place-items-center">
          <div className="absolute inset-1 rotate-45 border border-emerald-300/70 shadow-[0_0_16px_rgba(0,240,122,0.18)]" />
          <Zap className="relative h-5 w-5 text-emerald-300" />
        </div>
        <div>
          <p className="text-xl font-bold tracking-[0.08em] text-white">ARES</p>
          <p className="text-[8px] font-semibold uppercase tracking-[0.28em] text-slate-500">Trading intelligence</p>
        </div>
      </div>

      <div className="border-b border-white/[0.045] bg-[radial-gradient(circle_at_center,rgba(0,240,122,0.07),transparent_68%)] py-4">
        <RadarCore state={state} />
      </div>

      <nav className="mt-2 min-h-0 flex-1 overflow-y-auto">
        {primaryItems.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return <NavLink key={item.href} item={item} active={active} />;
        })}
        <details className="group border-t border-white/[0.04]" open={toolActive}>
          <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-3 text-[9px] font-semibold uppercase tracking-[0.18em] text-slate-700 transition hover:text-slate-400">
            Strategy systems
            <ChevronDown className="h-3.5 w-3.5 transition group-open:rotate-180" />
          </summary>
          <div className="pb-1">
            {toolItems.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return <NavLink key={item.href} item={item} active={active} compact />;
            })}
          </div>
        </details>
      </nav>

      <div className="mt-auto px-3 pb-3">
        <div className="mb-2 flex items-center justify-between rounded-lg border border-violet-300/[0.12] bg-violet-400/[0.045] px-3 py-2">
          <span className="text-[8px] font-semibold uppercase tracking-[0.17em] text-slate-600">Active version</span>
          <span className="max-w-[120px] truncate font-mono text-[9px] font-semibold text-violet-300">{strategyVersion}</span>
        </div>
        <details className="group relative">
          <summary className="flex h-9 cursor-pointer list-none items-center justify-between rounded-lg border border-emerald-300/[0.08] bg-[#03080b] px-3 text-[9px] font-semibold uppercase tracking-[0.18em] text-emerald-300 transition hover:border-emerald-300/20 hover:bg-emerald-300/[0.035]">
            <span className="flex items-center gap-2">
              <Zap className="h-3.5 w-3.5" />
              Quick actions
            </span>
            <ChevronDown className="h-3.5 w-3.5 text-slate-500 transition group-open:rotate-180 group-open:text-emerald-300" />
          </summary>

          <div className="absolute bottom-full left-0 right-0 z-30 mb-2 rounded-lg border border-emerald-300/[0.12] bg-[#03080b]/[0.98] p-2 shadow-[0_18px_55px_rgba(0,0,0,0.7),0_0_24px_rgba(0,240,122,0.05)] backdrop-blur-xl">
            <Link href="/coins" className="group flex items-center justify-between rounded-md border border-white/[0.045] bg-black/30 px-3 py-2.5 transition hover:border-emerald-300/15 hover:bg-emerald-300/[0.04]">
              <span className="flex items-center gap-2.5">
                <ScanSearch className="h-4 w-4 text-emerald-300" />
                <span><span className="block text-[10px] font-semibold text-slate-300">New scan</span><span className="text-[8px] text-slate-600">Analyze markets</span></span>
              </span>
              <ChevronRight className="h-3.5 w-3.5 text-emerald-300" />
            </Link>
            <Link href="/buy-signals" className="group mt-2 flex items-center justify-between rounded-md border border-white/[0.045] bg-black/30 px-3 py-2.5 transition hover:border-emerald-300/15 hover:bg-emerald-300/[0.04]">
              <span className="flex items-center gap-2.5">
                <Sparkles className="h-4 w-4 text-emerald-300" />
                <span><span className="block text-[10px] font-semibold text-slate-300">AI signals</span><span className="text-[8px] text-slate-600">View opportunities</span></span>
              </span>
              <ChevronRight className="h-3.5 w-3.5 text-emerald-300" />
            </Link>
          </div>
        </details>

        <div className="mt-2 flex items-center gap-3 rounded-lg border border-white/[0.045] bg-[#03070a] p-2.5">
          <div className="grid h-8 w-8 place-items-center rounded-full border border-violet-300/20 bg-violet-400/[0.08]">
            <Bot className="h-4 w-4 text-violet-300" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-semibold text-slate-200">ARES</p>
            <p className="text-[8px] uppercase tracking-wider text-slate-600">Autonomous trader</p>
          </div>
          <span className="live-dot h-1.5 w-1.5 rounded-full bg-emerald-400" />
        </div>
      </div>
    </aside>
  );
}
