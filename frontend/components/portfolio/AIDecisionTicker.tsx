"use client";

import { BrainCircuit } from "lucide-react";

export type DecisionTickerItem = {
  id: string;
  symbol: string;
  action: string;
  reason: string;
  tone: "cyan" | "green" | "rose" | "violet";
};

const toneClass = {
  cyan: "text-cyan-300",
  green: "text-emerald-300",
  rose: "text-rose-300",
  violet: "text-violet-300"
};

export function AIDecisionTicker({ items }: { items: DecisionTickerItem[] }) {
  const meaningful = items.slice(0, 8);
  if (!meaningful.length) return null;
  const loop = [...meaningful, ...meaningful];

  return (
    <section className="decision-ticker flex h-10 items-center overflow-hidden border border-emerald-300/[0.09] bg-[#02070a]/95">
      <div className="relative z-10 flex h-full shrink-0 items-center gap-2 border-r border-emerald-300/[0.1] bg-[#03090c] px-3">
        <BrainCircuit className="h-3.5 w-3.5 text-violet-300" />
        <span className="text-[9px] font-semibold uppercase tracking-[0.17em] text-slate-400">AI decision stream</span>
        <span className="live-dot h-1.5 w-1.5 rounded-full bg-emerald-400" />
      </div>
      <div className="min-w-0 flex-1 overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_4%,#000_96%,transparent)]">
        <div className="decision-ticker__track flex w-max items-center">
          {loop.map((item, index) => (
            <div key={`${item.id}-${index}`} className="flex shrink-0 items-center gap-2 px-5 font-mono text-[10px] uppercase tracking-[0.08em]">
              <span className="font-semibold text-slate-200">{item.symbol}</span>
              <span className="text-slate-700">·</span>
              <span className={toneClass[item.tone]}>{item.action}</span>
              <span className="text-slate-700">·</span>
              <span className="max-w-[260px] truncate text-slate-500">{item.reason}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
