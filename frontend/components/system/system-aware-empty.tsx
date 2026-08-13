"use client";

import { AlertTriangle, Radar, Radio } from "lucide-react";
import { cn } from "@/lib/utils/cn";

type EmptyStateKind = "positions" | "trades" | "narrative" | "provider";

const copy: Record<EmptyStateKind, { title: string; detail: string }> = {
  positions: {
    title: "Scanning for verified setups",
    detail: "No open positions · candidate radar remains active"
  },
  trades: {
    title: "Waiting for a verified setup",
    detail: "The next completed paper execution will appear here"
  },
  narrative: {
    title: "Searching narrative channels",
    detail: "Listening for fresh, independently confirmed token signals"
  },
  provider: {
    title: "Operating in degraded data mode",
    detail: "Core market monitoring remains online while this provider recovers"
  }
};

export function SystemAwareEmpty({
  kind,
  className,
  compact = false
}: {
  kind: EmptyStateKind;
  className?: string;
  compact?: boolean;
}) {
  const isProvider = kind === "provider";
  const Icon = isProvider ? AlertTriangle : kind === "narrative" ? Radio : Radar;

  return (
    <div className={cn("system-empty relative overflow-hidden text-center", compact ? "px-4 py-8" : "px-6 py-12", className)}>
      <div className={cn("system-empty__radar mx-auto grid place-items-center rounded-full", compact ? "h-14 w-14" : "h-20 w-20", isProvider && "system-empty__radar--degraded")}>
        <span className="system-empty__sweep" />
        <span className="system-empty__ring" />
        <Icon className={cn("relative z-10", compact ? "h-4 w-4" : "h-5 w-5", isProvider ? "text-amber-300" : "text-cyan-200")} />
      </div>
      <p className="mt-4 text-sm font-semibold text-slate-200">{copy[kind].title}</p>
      <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.13em] text-slate-600">{copy[kind].detail}</p>
    </div>
  );
}
