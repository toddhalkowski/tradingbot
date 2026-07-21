import { cn } from "@/lib/utils/cn";

export function CoinSignalBadge({ score }: { score: number }) {
  return (
    <span
      className={cn(
        "inline-flex min-w-10 justify-center rounded-md px-2 py-1 font-mono text-[11px] font-bold",
        score >= 80 && "bg-emerald-300 text-slate-950",
        score >= 60 && score < 80 && "bg-cyan-300 text-slate-950",
        score >= 40 && score < 60 && "bg-amber-300 text-slate-950",
        score < 40 && "bg-slate-700 text-slate-200"
      )}
    >
      {Math.round(score)}
    </span>
  );
}
