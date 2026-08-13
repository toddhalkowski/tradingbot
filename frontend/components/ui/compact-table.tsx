import { cn } from "@/lib/utils/cn";
import type { ReactNode } from "react";

export function CompactTable({
  children,
  className
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("command-panel hud-corners overflow-hidden rounded-2xl border border-emerald-300/10 bg-black/45 shadow-[0_24px_80px_rgba(0,0,0,0.28)]", className)}>
      <div className="max-h-[calc(100vh-245px)] overflow-auto">{children}</div>
    </div>
  );
}
