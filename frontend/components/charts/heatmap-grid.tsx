import { cn } from "@/lib/utils/cn";

export function HeatmapGrid({
  items
}: {
  items: Array<{
    label: string;
    value: string;
    detail: string;
    intensity: "low" | "medium" | "high" | "extreme";
  }>;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {items.map((item) => (
        <div
          key={item.label}
          className={cn(
            "rounded-2xl border p-4 transition hover:-translate-y-0.5",
            item.intensity === "low" && "border-emerald-300/15 bg-emerald-400/8",
            item.intensity === "medium" && "border-cyan-300/15 bg-cyan-400/8",
            item.intensity === "high" && "border-amber-300/20 bg-amber-400/10",
            item.intensity === "extreme" && "border-red-300/25 bg-red-500/10"
          )}
        >
          <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{item.label}</p>
          <p className="mt-2 font-mono text-lg font-semibold text-white">{item.value}</p>
          <p className="mt-1 text-xs text-slate-400">{item.detail}</p>
        </div>
      ))}
    </div>
  );
}
