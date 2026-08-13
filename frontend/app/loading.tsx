export default function Loading() {
  return (
    <div className="grid min-h-[60vh] place-items-center">
      <div className="text-center">
        <div className="relative mx-auto h-20 w-20">
          <div className="absolute inset-0 animate-spin rounded-full border border-cyan-300/10 border-t-cyan-300/80" />
          <div className="absolute inset-3 animate-[spin_1.8s_linear_infinite_reverse] rounded-full border border-blue-300/10 border-b-blue-300/70" />
          <div className="absolute inset-0 grid place-items-center">
            <span className="live-dot h-2 w-2 rounded-full bg-cyan-300" />
          </div>
        </div>
        <p className="mt-6 text-[10px] font-semibold uppercase tracking-[0.3em] text-cyan-200/65">Synchronizing command systems</p>
        <p className="mt-2 font-mono text-[10px] text-slate-700">MARKET · WALLET · RISK · STRATEGY</p>
      </div>
    </div>
  );
}
