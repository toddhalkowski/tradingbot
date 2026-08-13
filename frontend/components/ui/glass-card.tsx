"use client";

import { motion } from "framer-motion";
import { cn } from "@/lib/utils/cn";

export function GlassCard({
  children,
  className
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
      whileHover={{ y: -2 }}
      className={cn("glass command-panel hud-corners rounded-2xl p-5 transition-all duration-300 hover:border-emerald-300/20 hover:shadow-[0_24px_90px_rgba(0,240,122,0.07)]", className)}
    >
      {children}
    </motion.section>
  );
}
