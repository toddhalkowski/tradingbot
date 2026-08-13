export function DataSourceStatusPill({
  lastSync
}: {
  lastSync: string;
}) {
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-30 rounded-2xl border border-emerald-300/15 bg-slate-950/90 px-3 py-2 shadow-2xl shadow-black/50 backdrop-blur">
      <div className="flex items-center gap-2 text-[11px] text-slate-400">
        <span className="h-2 w-2 rounded-full bg-emerald-300 shadow-[0_0_12px_rgba(110,231,183,0.75)]" />
        <span className="font-semibold text-emerald-200">Dex Screener: Online</span>
      </div>
      <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
        <span className="h-2 w-2 rounded-full bg-emerald-300/80" />
        <span>Railway PostgreSQL: Online</span>
        <span className="text-slate-700">/</span>
        <span>Last sync: {lastSync}</span>
      </div>
    </div>
  );
}
