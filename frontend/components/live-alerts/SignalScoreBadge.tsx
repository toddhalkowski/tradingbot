import { cn } from "@/lib/utils/cn";

export function SignalScoreBadge({ score }: { score: number }) {
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2.5 py-1 font-mono text-xs font-bold",
        score >= 85 && "bg-emerald-300 text-slate-950",
        score >= 70 && score < 85 && "bg-cyan-300 text-slate-950",
        score >= 55 && score < 70 && "bg-amber-300 text-slate-950",
        score < 55 && "bg-slate-700 text-slate-200"
      )}
    >
      {score}/100
    </span>
  );
}
