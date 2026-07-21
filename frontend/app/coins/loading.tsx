export default function CoinsLoading() {
  return (
    <div className="space-y-3 pb-14">
      <section className="rounded-2xl border border-cyan-300/10 bg-black/55 p-4">
        <div className="h-4 w-16 animate-pulse rounded bg-cyan-300/10" />
        <div className="mt-3 h-7 w-80 max-w-full animate-pulse rounded bg-slate-700/40" />
      </section>
      <section className="rounded-2xl border border-cyan-300/10 bg-black/45 p-3">
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: 8 }).map((_, index) => (
            <div key={index} className="h-8 w-24 animate-pulse rounded-lg bg-slate-800/70" />
          ))}
        </div>
      </section>
      <div className="overflow-hidden rounded-2xl border border-cyan-300/10 bg-black/40">
        {Array.from({ length: 12 }).map((_, index) => (
          <div key={index} className="flex h-14 items-center gap-4 border-b border-cyan-300/8 px-3">
            <div className="h-7 w-7 animate-pulse rounded-full bg-cyan-300/10" />
            <div className="h-4 w-36 animate-pulse rounded bg-slate-800/80" />
            <div className="ml-auto h-4 w-20 animate-pulse rounded bg-slate-800/80" />
            <div className="h-4 w-20 animate-pulse rounded bg-slate-800/80" />
            <div className="h-4 w-16 animate-pulse rounded bg-slate-800/80" />
          </div>
        ))}
      </div>
    </div>
  );
}
