"use client";

import { RefreshCw } from "lucide-react";

export default function CoinsError({
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="grid min-h-[420px] place-items-center rounded-2xl border border-red-300/15 bg-black/45 p-6 text-center">
      <div>
        <p className="text-xs uppercase tracking-[0.24em] text-red-200/70">Coins</p>
        <h2 className="mt-3 text-xl font-semibold text-white">Could not load the screener.</h2>
        <p className="mt-2 max-w-md text-sm text-slate-400">
          The live token table could not refresh. Try again, or check the backend data source if this keeps happening.
        </p>
        <button
          type="button"
          onClick={reset}
          className="mt-5 inline-flex items-center gap-2 rounded-xl border border-cyan-300/15 bg-cyan-400/10 px-4 py-2 text-sm font-semibold text-cyan-100 transition hover:bg-cyan-400/20"
        >
          <RefreshCw className="h-4 w-4" />
          Retry screener
        </button>
      </div>
    </div>
  );
}
