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
    <div className={cn("overflow-hidden rounded-2xl border border-cyan-300/10 bg-black/40", className)}>
      <div className="max-h-[calc(100vh-245px)] overflow-auto">{children}</div>
    </div>
  );
}
