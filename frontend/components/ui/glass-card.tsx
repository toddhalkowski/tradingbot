import { cn } from "@/lib/utils/cn";

export function GlassCard({
  children,
  className
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <section className={cn("glass rounded-2xl p-5", className)}>{children}</section>;
}
