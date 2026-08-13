import type { Recommendation, RiskLevel, WalletStatus } from "@shared/types";
import { cn } from "@/lib/utils/cn";

const toneMap = {
  green: "border-emerald-300/20 bg-emerald-400/[0.07] text-emerald-200",
  cyan: "border-cyan-300/20 bg-cyan-400/[0.07] text-cyan-200",
  amber: "border-amber-300/20 bg-amber-400/[0.07] text-amber-200",
  red: "border-red-300/20 bg-red-400/[0.07] text-red-200",
  slate: "border-slate-300/15 bg-slate-400/[0.06] text-slate-300"
};

export function StatusBadge({ label, tone = "slate" }: { label: string; tone?: keyof typeof toneMap }) {
  return (
    <span className={cn("inline-flex rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] backdrop-blur", toneMap[tone])}>
      {label}
    </span>
  );
}

export function RiskBadge({ risk }: { risk: RiskLevel }) {
  const tone = risk === "Low" ? "green" : risk === "Medium" ? "amber" : "red";
  return <StatusBadge label={`${risk} risk`} tone={tone} />;
}

export function RecommendationBadge({ recommendation }: { recommendation: Recommendation }) {
  const tone = recommendation.includes("BUY") ? "green" : recommendation === "WATCH" ? "cyan" : recommendation === "HOLD" ? "amber" : "red";
  return <StatusBadge label={recommendation.replace("_", " ")} tone={tone} />;
}

export function WalletStatusBadge({ status }: { status: WalletStatus }) {
  const tone = status === "Hot" || status === "Tracking" ? "green" : status === "Learning" ? "cyan" : status === "Watchlist" || status === "Needs more data" ? "amber" : "slate";
  return <StatusBadge label={status} tone={tone} />;
}
