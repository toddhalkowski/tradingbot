import { cn } from "@/lib/utils/cn";

export function AlertLatencyBadge({ latencyMs }: { latencyMs: number }) {
  return (
    <span
      className={cn(
        "inline-flex rounded-full border px-2.5 py-1 font-mono text-xs font-semibold",
        latencyMs <= 1000 && "border-emerald-300/30 bg-emerald-400/10 text-emerald-200",
        latencyMs > 1000 && latencyMs <= 3000 && "border-cyan-300/30 bg-cyan-400/10 text-cyan-200",
        latencyMs > 3000 && "border-amber-300/30 bg-amber-400/10 text-amber-200"
      )}
    >
      {latencyMs}ms
    </span>
  );
}
