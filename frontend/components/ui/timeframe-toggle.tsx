"use client";

import { cn } from "@/lib/utils/cn";

export type Timeframe = "5M" | "1H" | "6H" | "24H";

const timeframes: Timeframe[] = ["5M", "1H", "6H", "24H"];

export function TimeframeToggle({
  value,
  onChange
}: {
  value: Timeframe;
  onChange: (value: Timeframe) => void;
}) {
  return (
    <div className="inline-flex rounded-xl border border-cyan-300/10 bg-slate-950/80 p-1">
      {timeframes.map((timeframe) => (
        <button
          key={timeframe}
          type="button"
          onClick={() => onChange(timeframe)}
          className={cn(
            "rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-400 transition hover:text-white",
            value === timeframe && "bg-cyan-300 text-slate-950 shadow-[0_0_18px_rgba(34,211,238,0.22)] hover:text-slate-950"
          )}
        >
          {timeframe}
        </button>
      ))}
    </div>
  );
}
