import { prisma } from "../src/db/client.js";
const rows=await prisma.$queryRaw<Array<Record<string,unknown>>>`
  SELECT p.token_symbol symbol,p.realized_pnl_usd::float8 pnl,p.realized_return_pct::float8 ret,
    p.max_gain_percent::float8 "maxGain",p.max_drawdown_percent::float8 "maxDrawdown",p.exit_reason "exitReason",
    d.evaluation_json#>>'{evaluation,launchStage}' stage,
    d.evaluation_json#>>'{exitPlan,templateName}' template,
    (d.evaluation_json#>>'{evaluation,v8Band,marketCapUsd}')::float8 "marketCap",
    (d.evaluation_json#>>'{evaluation,v8Band,liquidityUsd}')::float8 liquidity,
    (d.evaluation_json#>>'{evaluation,v8Band,liquidityToMarketCapRatio}')::float8 "liquidityRatio",
    (d.evaluation_json#>>'{evaluation,activity,volumeToLiquidityRatio}')::float8 "volumeLiquidity",
    (d.evaluation_json#>>'{evaluation,activity,volumeToMarketCapRatio}')::float8 "volumeMarketCap",
    (d.evaluation_json#>>'{evaluation,activity,transactionCount}')::float8 txns,
    (d.evaluation_json#>>'{evaluation,activity,buyPressure}')::float8 "buyPressure",
    (d.evaluation_json#>>'{evaluation,activity,liquidityChangePercent}')::float8 "liquidityChange",
    (d.evaluation_json#>>'{evaluation,activity,volumeRetentionRatio}')::float8 "volumeRetention",
    (d.evaluation_json#>>'{evaluation,activity,priceAcceleration}')::float8 acceleration,
    (d.evaluation_json#>>'{evaluation,activity,distanceFromRecentHighPercent}')::float8 "distanceHigh",
    (d.evaluation_json#>>'{evaluation,activity,fullWindowMaxLiquidityDrawdownPercent}')::float8 "windowLiquidityDrawdown",
    (d.evaluation_json#>>'{evaluation,activity,fullWindowWorstPriceChange5m}')::float8 "worstFiveMinute",
    (d.evaluation_json#>>'{evaluation,activity,fullWindowPriceRangePercent}')::float8 "windowPriceRange",
    (d.evaluation_json#>>'{evaluation,activity,fullWindowRecoveryFromLowPercent}')::float8 recovery,
    (d.evaluation_json#>>'{evaluation,execution,roundTripCostPercent}')::float8 "roundTripCost",
    (d.evaluation_json#>>'{evaluation,collapseRiskShadow,flagged}')::boolean "collapseShadow",
    p.opened_at "openedAt",p.closed_at "closedAt"
  FROM v8_paper_decisions d JOIN paper_positions p ON p.id=d.paper_position_id
  WHERE d.decision_schema_version='v8-early-meme-40k-100k-v4' AND p.status NOT IN ('OPEN','PARTIALLY_CLOSED')
  ORDER BY p.opened_at`;
const fields=["marketCap","liquidity","liquidityRatio","volumeLiquidity","volumeMarketCap","txns","buyPressure","liquidityChange","volumeRetention","acceleration","distanceHigh","windowLiquidityDrawdown","worstFiveMinute","windowPriceRange","recovery","roundTripCost","maxGain","maxDrawdown"];
const summarize=(items:Array<Record<string,unknown>>)=>Object.fromEntries(fields.map(field=>{
  const values=items.map(x=>Number(x[field])).filter(Number.isFinite).sort((a,b)=>a-b);
  return [field,values.length?{n:values.length,avg:values.reduce((a,b)=>a+b,0)/values.length,median:values[Math.floor(values.length/2)],min:values[0],max:values.at(-1)}:null];
}));
const groups={wins:rows.filter(x=>Number(x.pnl)>0),losses:rows.filter(x=>Number(x.pnl)<=0),collapses:rows.filter(x=>x.exitReason==='LIQUIDITY_COLLAPSE'),ordinaryLosses:rows.filter(x=>Number(x.pnl)<=0&&x.exitReason!=='LIQUIDITY_COLLAPSE')};
const groupBy=(key:string)=>rows.reduce<Record<string,Array<Record<string,unknown>>>>((out,row)=>{
  const value=String(row[key]);(out[value]??=[]).push(row);return out;
},{});
const passesOptimizedProfile=(row:Record<string,unknown>)=>{
  const broad=Number(row.volumeLiquidity)>=.5&&Number(row.volumeMarketCap)>=.15&&Number(row.txns)>=200&&
    Number(row.liquidityChange)>=12&&Number(row.volumeRetention)>=.9&&Number(row.worstFiveMinute)>=-10&&Number(row.buyPressure)>=.6;
  const steady=Number(row.volumeLiquidity)>=.05&&Number(row.volumeLiquidity)<=.35&&Number(row.txns)>=30&&
    Number(row.buyPressure)>=.65&&Number(row.liquidityChange)>=0&&Number(row.volumeRetention)>=.75&&
    Number(row.acceleration)>=-3&&Number(row.acceleration)<=10&&Number(row.worstFiveMinute)>=-10&&
    Number(row.windowLiquidityDrawdown)>-8;
  return (broad||steady)&&Number(row.liquidity)>=18_000&&Number(row.roundTripCost)<=8;
};
const optimized=rows.filter(passesOptimizedProfile);
console.log(JSON.stringify({rows,groups:Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,{count:v.length,pnl:v.reduce((a,x)=>a+Number(x.pnl),0),factors:summarize(v)}])),byStage:groupBy("stage"),byTemplate:groupBy("template"),optimizedCounterfactual:{warning:"Retrospective small-sample hypothesis only; requires a clean prospective cohort.",selected:optimized.length,wins:optimized.filter(x=>Number(x.pnl)>0).length,pnlUsingHistoricalExits:optimized.reduce((a,x)=>a+Number(x.pnl),0),symbols:optimized.map(x=>x.symbol)}},null,2));
await prisma.$disconnect();
