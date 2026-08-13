"use client";

import { motion } from "framer-motion";
import { usePathname } from "next/navigation";
import {
  Activity,
  BellRing,
  BrainCircuit,
  Crosshair,
  Radar,
  ScanSearch,
  Settings2,
  ShieldCheck,
  WalletCards,
  Waves
} from "lucide-react";

const moduleMeta: Record<string, { label: string; code: string; icon: typeof Activity; accent: string }> = {
  "/coins": { label: "Market Scanner", code: "MKT-01", icon: ScanSearch, accent: "cyan" },
  "/wallets": { label: "Wallet Intelligence", code: "WLT-20", icon: WalletCards, accent: "emerald" },
  "/buy-signals": { label: "Entry Signals", code: "SIG-B", icon: Crosshair, accent: "emerald" },
  "/sell-signals": { label: "Exit Signals", code: "SIG-S", icon: Waves, accent: "rose" },
  "/paper-trades": { label: "Trade Simulation", code: "SIM-01", icon: Activity, accent: "amber" },
  "/narratives": { label: "Narrative Radar", code: "X-RDR", icon: Radar, accent: "violet" },
  "/learning": { label: "Learning Core", code: "AI-LRN", icon: BrainCircuit, accent: "violet" },
  "/decision-debugger": { label: "Decision Audit", code: "DBG-01", icon: ShieldCheck, accent: "cyan" },
  "/live-alerts": { label: "Signal Stream", code: "NTF-01", icon: BellRing, accent: "cyan" },
  "/settings": { label: "System Controls", code: "SYS-CFG", icon: Settings2, accent: "slate" }
};

export function PageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const route = Object.keys(moduleMeta).find((key) => pathname === key || pathname.startsWith(`${key}/`));
  const meta = route ? moduleMeta[route] : null;
  const isPortfolio = pathname === "/" || pathname === "/portfolio" || pathname === "/dashboard";
  const Icon = meta?.icon ?? Activity;

  return (
    <motion.div
      key={pathname}
      initial={{ opacity: 0, y: 10, filter: "blur(5px)" }}
      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
      className={isPortfolio ? "" : `secondary-command-page accent-${meta?.accent ?? "cyan"}`}
    >
      {!isPortfolio && meta ? (
        <div className="module-rail" aria-label={`${meta.label} module status`}>
          <div className="module-rail__identity">
            <span className="module-rail__icon"><Icon className="h-3.5 w-3.5" /></span>
            <span>{meta.label}</span>
            <span className="module-rail__code">{meta.code}</span>
          </div>
          <div className="module-rail__telemetry">
            <span><i className="live-dot" /> LIVE DATA</span>
            <span className="hidden sm:inline">SOLANA MAINNET</span>
            <span className="hidden md:inline">PAPER MODE</span>
          </div>
        </div>
      ) : null}
      {children}
    </motion.div>
  );
}
