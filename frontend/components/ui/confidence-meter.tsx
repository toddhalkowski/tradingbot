import { cn } from "@/lib/utils/cn";

export function ConfidenceMeter({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cn("min-w-[8rem]", className)}>
      <div className="mb-1 flex items-center justify-between text-xs text-slate-400">
        <span>Confidence</span>
        <span>{value}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-800">
        <div
          className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-blue-500 shadow-[0_0_20px_rgba(56,189,248,0.45)]"
          style={{ width: `${Math.min(value, 100)}%` }}
        />
      </div>
    </div>
  );
}
