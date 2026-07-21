"use client";

import { Copy } from "lucide-react";

export function CopyContractButton({ address }: { address: string }) {
  return (
    <button
      type="button"
      onClick={() => navigator.clipboard.writeText(address)}
      className="inline-flex items-center justify-center gap-2 rounded-xl border border-cyan-300/15 bg-cyan-400/10 px-3 py-2 text-sm font-semibold text-cyan-100 transition hover:bg-cyan-400/20"
    >
      <Copy className="h-4 w-4" />
      Copy
    </button>
  );
}
