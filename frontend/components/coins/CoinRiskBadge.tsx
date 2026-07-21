import type { RiskLevel } from "@shared/types";
import { cn } from "@/lib/utils/cn";

export function CoinRiskBadge({ risk }: { risk: RiskLevel }) {
  const label = risk === "Medium" ? "Med" : risk;
  return (
    <span
      className={cn(
        "inline-flex rounded-md border px-2 py-1 text-[11px] font-semibold",
        risk === "Low" && "border-emerald-300/25 bg-emerald-400/10 text-emerald-200",
        risk === "Medium" && "border-amber-300/25 bg-amber-400/10 text-amber-200",
        risk === "High" && "border-red-300/25 bg-red-400/10 text-red-200",
        risk === "Extreme" && "border-red-300/40 bg-red-500/20 text-red-100"
      )}
    >
      {label}
    </span>
  );
}
