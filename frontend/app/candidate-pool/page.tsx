import { api } from "@/lib/api/client";
import { Activity, Archive, DatabaseZap, Orbit, Radar, Route, ShieldCheck, Sparkles } from "lucide-react";

const number = (value: unknown) => Number(value ?? 0).toLocaleString();
const pct = (matched: unknown, detected: unknown) => {
  const total = Number(detected ?? 0);
  return total ? `${(Number(matched ?? 0) / total * 100).toFixed(1)}%` : "—";
};

function Metric({ label, value, hint, tone="cyan" }: { label:string; value:string; hint:string; tone?:"cyan"|"green"|"violet"|"amber" }) {
  const tones={cyan:"text-cyan-300 border-cyan-300/15",green:"text-emerald-300 border-emerald-300/15",violet:"text-violet-300 border-violet-300/15",amber:"text-amber-300 border-amber-300/15"};
  return <div className={`rounded-xl border bg-[#050a0e]/90 p-4 ${tones[tone]}`}>
    <p className="text-[9px] uppercase tracking-[0.18em] text-slate-600">{label}</p>
    <p className={`mt-2 font-mono text-2xl font-semibold ${tones[tone].split(" ")[0]}`}>{value}</p>
    <p className="mt-1 text-[10px] text-slate-600">{hint}</p>
  </div>;
}

export default async function CandidatePoolPage() {
  const data=await api.candidatePool(); const c=data.composition; const latest=data.funnel[0] as Record<string,unknown>|undefined;
  return <main className="min-h-screen space-y-5 bg-[#010406] p-5 text-slate-200 xl:p-7">
    <header className="flex items-end justify-between border-b border-cyan-300/10 pb-5">
      <div><div className="flex items-center gap-2 text-cyan-300"><DatabaseZap className="h-4 w-4"/><span className="text-[9px] uppercase tracking-[0.24em]">Discovery intelligence</span></div><h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">Candidate Pool Control</h1><p className="mt-1 text-xs text-slate-600">Active membership, source quality and four-snapshot readiness. Historical token evidence is never deleted.</p></div>
      <div className="flex items-center gap-2 rounded-full border border-emerald-300/15 bg-emerald-400/[0.04] px-3 py-1.5 text-[9px] uppercase tracking-widest text-emerald-300"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-300"/>Live pool telemetry</div>
    </header>
    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
      <Metric label="Stored history" value={number(c.storedHistory ?? c.history)} hint="Preserved token evidence" tone="cyan"/>
      <Metric label="Live pool" value={number(c.livePool ?? c.active)} hint={`Target ≤ ${number(data.targets.activeLimit)}`} tone="cyan"/>
      <Metric label="Trade-ready" value={number(c.currentlyTradeReady ?? c.effectiveQualified)} hint={`Recovery floor ${number(data.targets.effectiveQualifiedFloor)}`} tone="green"/>
      <Metric label="Fresh <6h" value={number(c.freshUnder6h)} hint={`Target ${number(data.targets.freshTarget)}`} tone="violet"/>
      <Metric label="Four snapshots" value={number(c.fourSnapshotReady)} hint={`${number(c.warmingUp)} still warming`} tone="green"/>
      <Metric label="Deprioritized" value={number(c.deprioritized)} hint="Outside active strategy slots" tone="amber"/>
      <Metric label="Archived" value={number(c.archived)} hint={`${number(c.history)} retained historically`} tone="cyan"/>
    </section>
    <section className="overflow-hidden rounded-xl border border-fuchsia-300/15 bg-[radial-gradient(circle_at_top_right,rgba(168,85,247,.09),transparent_38%),#04070b] p-5">
      <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
        <div><div className="flex items-center gap-2 text-fuchsia-300"><Sparkles className="h-4 w-4"/><h2 className="text-xs font-semibold uppercase tracking-[0.16em]">V8 early-launch pool</h2></div><p className="mt-1 text-[10px] text-slate-600">Dedicated Pump.fun/PumpSwap discovery · $40k–$100k market cap · liquidity ≥10% of market cap · 15m–12h age</p></div>
        <div className="rounded-full border border-fuchsia-300/15 bg-fuchsia-400/[0.04] px-3 py-1.5 font-mono text-[9px] uppercase tracking-widest text-fuchsia-200">{number(data.v8.dedicatedLane)} / {number(data.targets.v8WarmupCap)} warm-up slots</div>
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <Metric label="Cap matched" value={number(data.v8.marketCapBand)} hint="$40k–$100k active" tone="violet"/>
        <Metric label="Liquidity passed" value={number(data.v8.liquidityRatioPassed)} hint="At least 10% of cap" tone="cyan"/>
        <Metric label="Age eligible" value={number(data.v8.ageEligible)} hint="15 minutes–12 hours" tone="green"/>
        <Metric label="Preferred age" value={number(data.v8.preferredAge)} hint="15 minutes–3 hours" tone="violet"/>
        <Metric label="Ready to evaluate" value={number(data.v8.fourSnapshotReady)} hint="Four snapshots collected" tone="green"/>
      </div>
    </section>
    <section className="rounded-xl border border-fuchsia-300/10 bg-[#05070b] p-5">
      <div className="flex items-center gap-2"><Activity className="h-4 w-4 text-fuchsia-300"/><h2 className="text-xs font-semibold uppercase tracking-[0.16em]">PumpPortal source quality</h2></div>
      <p className="mt-1 text-[10px] text-slate-600">Migration and sampled new-token streams are measured independently through trade outcomes.</p>
      <div className="mt-4 overflow-x-auto rounded-lg border border-white/[0.05]"><table className="min-w-[960px] w-full text-left text-[10px]"><thead className="bg-white/[0.025] text-slate-600"><tr><th className="p-3">Stream</th><th>Received</th><th>Sampled</th><th>DEX matched</th><th>Approaching</th><th>In band</th><th>4 snapshots</th><th>Approved</th><th>Traded</th><th>Profitable</th><th>Net P/L</th><th>Severe</th><th>Collapse</th></tr></thead><tbody>{(data.pumpPortal??[]).map((row:Record<string,unknown>)=><tr key={String(row.event_type)} className="border-t border-white/[0.04]"><td className="p-3 font-mono text-fuchsia-200">{String(row.event_type).replaceAll("_"," ")}</td><td>{number(row.received)}</td><td>{number(row.sampled)}</td><td>{number(row.dexMatched)}</td><td>{number(row.approachingBand)}</td><td>{number(row.enteredV8Band)}</td><td>{number(row.fourSnapshots)}</td><td>{number(row.approved)}</td><td>{number(row.traded)}</td><td className="text-emerald-300">{number(row.profitable)}</td><td className={Number(row.netPnlUsd)>=0?"text-emerald-300":"text-rose-300"}>${Number(row.netPnlUsd??0).toFixed(2)}</td><td>{number(row.severeLosses)}</td><td>{number(row.liquidityCollapses)}</td></tr>)}</tbody></table></div>
    </section>
    <section className="grid gap-4 xl:grid-cols-[1.25fr_.75fr]">
      <div className="rounded-xl border border-white/[0.07] bg-[#04090d] p-5"><div className="mb-4 flex items-center gap-2"><Route className="h-4 w-4 text-cyan-300"/><h2 className="text-xs font-semibold uppercase tracking-[0.16em]">Latest source funnel</h2></div>
        <div className="grid grid-cols-3 gap-2 md:grid-cols-5">{[["Discovered",latest?.discovered],["Enriched",latest?.enriched],["Age valid",latest?.age_valid],["Activity pass",latest?.activity_passed],["Stored",latest?.stored]].map(([label,value])=><div key={String(label)} className="rounded-lg border border-white/[0.05] bg-black/25 p-3"><p className="text-[8px] uppercase tracking-wider text-slate-600">{String(label)}</p><p className="mt-1 font-mono text-lg text-slate-200">{number(value)}</p></div>)}</div>
        <div className="mt-5 overflow-hidden rounded-lg border border-white/[0.05]"><table className="w-full text-left text-[10px]"><thead className="bg-white/[0.025] text-slate-600"><tr><th className="p-3">Source</th><th>Unique seen</th><th>Unique qualified</th><th>Yield</th><th>Cooldown</th></tr></thead><tbody>{data.sources.slice(0,12).map(s=><tr key={s.source} className="border-t border-white/[0.04]"><td className="p-3 font-mono text-cyan-200">{s.source}</td><td>{number(s.discovered)}</td><td className="text-emerald-300">{number(s.uniqueQualified)}</td><td>{pct(s.uniqueQualified,s.discovered)}</td><td className={s.cooldownUntil?"text-amber-300":"text-slate-600"}>{s.cooldownUntil?"Cooling":"Ready"}</td></tr>)}</tbody></table></div>
      </div>
      <div className="space-y-4">
        <div className="rounded-xl border border-violet-300/10 bg-[#05080d] p-5"><div className="flex items-center gap-2"><Orbit className="h-4 w-4 text-violet-300"/><h2 className="text-xs font-semibold uppercase tracking-[0.16em]">Version & evidence lanes</h2></div><div className="mt-4 space-y-2">{data.lanes.map(l=><div key={`${l.lane}:${l.state}`} className="flex items-center justify-between rounded-lg border border-white/[0.05] bg-black/20 px-3 py-2"><span className="font-mono text-[9px] text-slate-400">{l.lane} · {l.state}</span><span className="font-mono text-xs text-violet-200">{l.count}</span></div>)}</div></div>
        <div className="rounded-xl border border-cyan-300/10 bg-[#05090d] p-5"><div className="flex items-center gap-2"><Radar className="h-4 w-4 text-cyan-300"/><h2 className="text-xs font-semibold uppercase tracking-[0.16em]">Evidence → DEX match</h2></div><div className="mt-4 grid grid-cols-2 gap-3"><Metric label="X exact" value={pct(data.matches.xDexMatched,data.matches.xDetected)} hint={`${number(data.matches.xDexMatched)} / ${number(data.matches.xDetected)} calls`}/><Metric label="Wallet mint" value={pct(data.matches.walletDexMatched,data.matches.walletDetected)} hint={`${number(data.matches.walletDexMatched)} / ${number(data.matches.walletDetected)} buys`} tone="violet"/></div></div>
        <div className="rounded-xl border border-amber-300/10 bg-[#090905] p-5"><div className="flex items-center gap-2"><Archive className="h-4 w-4 text-amber-300"/><h2 className="text-xs font-semibold uppercase tracking-[0.16em]">Active-pool exits</h2></div><div className="mt-3 space-y-2">{data.exits.length?data.exits.map(e=><div key={e.reason} className="flex justify-between text-[10px]"><span className="text-slate-500">{e.reason.replaceAll("_"," ")}</span><span className="font-mono text-amber-200">{e.count}</span></div>):<p className="text-[10px] text-slate-600">No archived candidates yet.</p>}</div></div>
      </div>
    </section>
    <footer className="flex items-center gap-2 text-[9px] uppercase tracking-wider text-slate-700"><ShieldCheck className="h-3.5 w-3.5"/>Discovery only · strategy gates unchanged · shadow lanes have zero direct influence</footer>
  </main>;
}
