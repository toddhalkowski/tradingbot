"use client";

import { ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils/cn";

export function ExternalLinkIconButton({
  href,
  label = "Open external link",
  className
}: {
  href?: string;
  label?: string;
  className?: string;
}) {
  if (!href) {
    return <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-700">-</span>;
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label={label}
      onClick={(event) => event.stopPropagation()}
      className={cn("inline-flex h-7 w-7 items-center justify-center rounded-lg border border-cyan-300/10 bg-slate-950/70 text-slate-400 transition hover:border-cyan-300/30 hover:text-cyan-200", className)}
    >
      <ExternalLink className="h-3.5 w-3.5" />
    </a>
  );
}
