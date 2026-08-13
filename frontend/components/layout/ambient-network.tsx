"use client";

import { motion } from "framer-motion";

export function AmbientNetwork() {
  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      <div className="command-grid absolute inset-0" />
      <div className="scanline absolute inset-x-0 top-0 h-48" />
      <motion.div
        className="absolute -left-40 top-[-18rem] h-[42rem] w-[42rem] rounded-full bg-emerald-500/[0.055] blur-[130px]"
        animate={{ x: [0, 90, 0], y: [0, 50, 0], opacity: [0.35, 0.7, 0.35] }}
        transition={{ duration: 18, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.div
        className="absolute -right-48 top-[12%] h-[38rem] w-[38rem] rounded-full bg-indigo-500/[0.07] blur-[150px]"
        animate={{ x: [0, -70, 0], y: [0, 100, 0], opacity: [0.3, 0.6, 0.3] }}
        transition={{ duration: 24, repeat: Infinity, ease: "easeInOut" }}
      />
      <div className="absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t from-cyan-950/[0.06] to-transparent" />
    </div>
  );
}
