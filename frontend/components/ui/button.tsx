import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils/cn";

export function Button({
  children,
  className,
  disabled,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      disabled={disabled}
      {...props}
      className={cn(
        "hud-corners inline-flex items-center justify-center border border-cyan-300/20 bg-cyan-400/[0.08] px-4 py-2 text-sm font-semibold text-cyan-100 shadow-[inset_0_1px_rgba(255,255,255,0.04)] transition duration-200 hover:-translate-y-0.5 hover:border-cyan-300/45 hover:bg-cyan-300/[0.14] hover:shadow-[0_0_28px_rgba(34,211,238,0.12)] focus:outline-none focus:ring-2 focus:ring-cyan-300/40 disabled:cursor-not-allowed disabled:opacity-45",
        className
      )}
    >
      {children}
    </button>
  );
}
