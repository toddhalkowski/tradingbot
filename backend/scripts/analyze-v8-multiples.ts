import { prisma } from "../src/db/client.js";

const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
  SELECT p.id,p.token_symbol symbol,p.opened_at "openedAt",p.closed_at "closedAt",
    p.average_entry_price_usd::float8 "entryPrice",p.realized_pnl_usd::float8 pnl,
    p.realized_return_pct::float8 "realizedReturn",p.max_gain_percent::float8 "heldMaxGain",
    p.max_drawdown_percent::float8 "heldMaxDrawdown",p.exit_reason "exitReason",
    d.decision_schema_version "decisionSchema",
    post.samples::int "postSamples",post.last_observed_at "lastObservedAt",
    post.max_1h::float8 "max1h",post.max_6h::float8 "max6h",post.max_24h::float8 "max24h"
  FROM paper_positions p
  LEFT JOIN v8_paper_decisions d ON d.paper_position_id=p.id
  LEFT JOIN LATERAL (
    SELECT count(*) samples,max(s.observed_at) last_observed_at,
      max(s.price_usd) FILTER (WHERE s.observed_at<=p.opened_at+interval '1 hour') max_1h,
      max(s.price_usd) FILTER (WHERE s.observed_at<=p.opened_at+interval '6 hours') max_6h,
      max(s.price_usd) FILTER (WHERE s.observed_at<=p.opened_at+interval '24 hours') max_24h
    FROM pair_metric_snapshots s
    WHERE lower(s.pair_address)=lower(p.pair_address)
      AND s.observed_at>=p.opened_at AND s.observed_at<=p.opened_at+interval '24 hours'
  ) post ON true
  WHERE p.strategy_lane='V8' AND p.status NOT IN ('OPEN','PARTIALLY_CLOSED')
  ORDER BY p.opened_at
`;

const gain=(price:unknown,entry:unknown)=>Number(price)>0&&Number(entry)>0?(Number(price)/Number(entry)-1)*100:null;
const enriched=rows.map(row=>({
  ...row,
  observedMaxGain1h:gain(row.max1h,row.entryPrice),
  observedMaxGain6h:gain(row.max6h,row.entryPrice),
  observedMaxGain24h:gain(row.max24h,row.entryPrice)
}));
const thresholds=[10,15,20,25,50,100,200,300];
const summarize=(items:typeof enriched,key:"heldMaxGain"|"observedMaxGain1h"|"observedMaxGain6h"|"observedMaxGain24h")=>{
  const values=items.map(row=>Number(row[key])).filter(Number.isFinite).sort((a,b)=>a-b);
  return {
    measured:values.length,
    average:values.length?values.reduce((a,b)=>a+b,0)/values.length:null,
    median:values.length?values[Math.floor(values.length/2)]:null,
    maximum:values.at(-1)??null,
    thresholds:Object.fromEntries(thresholds.map(threshold=>[`${threshold}%`,{
      count:values.filter(value=>value>=threshold).length,
      rate:values.length?values.filter(value=>value>=threshold).length/values.length*100:0
    }]))
  };
};
const clean=enriched.filter(row=>row.decisionSchema==="v8-early-meme-40k-100k-v4");
console.log(JSON.stringify({
  caveat:"Post-entry multiples use persisted pair snapshots only; incomplete coverage is never treated as proof a threshold was not reached.",
  allV8:{positions:enriched.length,held:summarize(enriched,"heldMaxGain"),oneHour:summarize(enriched,"observedMaxGain1h"),sixHours:summarize(enriched,"observedMaxGain6h"),twentyFourHours:summarize(enriched,"observedMaxGain24h")},
  cleanV8V4:{positions:clean.length,held:summarize(clean,"heldMaxGain"),oneHour:summarize(clean,"observedMaxGain1h"),sixHours:summarize(clean,"observedMaxGain6h"),twentyFourHours:summarize(clean,"observedMaxGain24h")},
  rows:enriched
},null,2));
await prisma.$disconnect();
