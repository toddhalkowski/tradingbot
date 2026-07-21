import { ArrowUpRight, LucideIcon } from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import { cn } from "@/lib/utils/cn";

export function StatCard({
  label,
  value,
  detail,
  icon: Icon,
  tone = "cyan"
}: {
  label: string;
  value: string;
  detail: string;
  icon: LucideIcon;
  tone?: "cyan" | "green" | "amber" | "red";
}) {
  const toneClass = {
    cyan: "text-cyan-200 bg-cyan-400/10",
    green: "text-emerald-200 bg-emerald-400/10",
    amber: "text-amber-200 bg-amber-400/10",
    red: "text-red-200 bg-red-400/10"
  }[tone];

  return (
    <GlassCard className="group relative overflow-hidden">
      <div className="absolute -right-8 -top-8 h-24 w-24 rounded-full bg-cyan-400/10 blur-2xl transition group-hover:bg-cyan-400/20" />
      <div className="relative flex items-start justify-between gap-4">
        <div>
          <p className="text-sm text-slate-400">{label}</p>
          <p className="mt-3 text-3xl font-semibold tracking-tight text-white">{value}</p>
          <p className="mt-2 text-sm text-slate-400">{detail}</p>
        </div>
        <div className={cn("rounded-2xl p-3", toneClass)}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
      <ArrowUpRight className="absolute bottom-5 right-5 h-4 w-4 text-cyan-200/45" />
    </GlassCard>
  );
}
