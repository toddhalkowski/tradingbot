import { cn } from "@/lib/utils/cn";
import { formatPercent } from "@/lib/utils/format";

export function CoinChangeCell({ value }: { value?: number | null }) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return <span className="font-mono text-xs text-slate-600">N/A</span>;
  }

  return (
    <span className={cn("font-mono text-xs font-semibold", value > 0 && "text-emerald-300", value < 0 && "text-red-300", value === 0 && "text-slate-500")}>
      {formatPercent(value)}
    </span>
  );
}
