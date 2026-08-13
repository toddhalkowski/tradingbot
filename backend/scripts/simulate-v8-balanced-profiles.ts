import { prisma } from "../src/db/client.js";
const rows=await prisma.$queryRaw<Array<{tokenAddress:string;evaluation:Record<string,any>}>>`
  SELECT token_address "tokenAddress",evaluation_json->'evaluation' evaluation
  FROM v8_paper_decisions WHERE decision_schema_version='v8-optimized-organic-expansion-v5'
  ORDER BY created_at`;
const omit=new Set(["evidenceDerivedEntryProfile","persistentOrganicPressure"]);
const result=rows.map(row=>{
 const a=row.evaluation.activity??{},b=row.evaluation.v8Band??{},c=row.evaluation.checks??{};
 const obs=c.persistentOrganicPressure===true?3:0;
 const profiles={
  ORGANIC_EXPANSION:[a.volumeToLiquidityRatio>=.35,a.volumeToMarketCapRatio>=.08,a.transactionCount>=120,a.liquidityChangePercent>=3,a.volumeRetentionRatio>=.75,a.buyPressure>=.58,obs>=2,a.fullWindowWorstPriceChange5m>=-10],
  STEADY_PRESSURE:[a.volumeToLiquidityRatio>=.04,a.volumeToLiquidityRatio<=.45,a.transactionCount>=40,a.buyPressure>=.62,a.liquidityChangePercent>=0,a.volumeRetentionRatio>=.70,a.priceAcceleration>=-4,a.priceAcceleration<=12,obs>=2,a.fullWindowWorstPriceChange5m>=-10,a.fullWindowMaxLiquidityDrawdownPercent>-8],
  CONTROLLED_ACCELERATION:[a.volumeToLiquidityRatio>=.20,a.volumeToMarketCapRatio>=.05,a.transactionCount>=100,a.buyPressure>=.58,a.liquidityChangePercent>=2,a.volumeRetentionRatio>=.75,a.priceAcceleration>=0,a.priceAcceleration<=15,obs>=2,a.fullWindowWorstPriceChange5m>=-10,a.fullWindowMaxLiquidityDrawdownPercent>-8]
 };
 const entries=Object.entries(profiles).map(([name,checks])=>({name,misses:checks.filter(value=>!value).length})).sort((x,y)=>x.misses-y.misses);
 const complete=entries.find(x=>x.misses===0)?.name??null;
 const exploratory=!complete&&entries[0].misses===1&&b.marketCapUsd>=40000&&b.marketCapUsd<=100000&&b.liquidityUsd>=18000&&a.transactionCount>=150&&a.volumeToLiquidityRatio>=.25&&a.volumeToMarketCapRatio>=.06&&a.buyPressure>=.58&&a.liquidityChangePercent>=0&&a.volumeRetentionRatio>=.70&&a.fullWindowWorstPriceChange5m>=-10;
 const safetyFailed=Object.entries(c).filter(([name,passed])=>!passed&&!omit.has(name)).map(([name])=>name);
 return {tokenAddress:row.tokenAddress,profile:complete??(exploratory?"EXPLORATORY_NEAR_MATCH":"NONE"),closestProfile:entries[0].name,closestMisses:entries[0].misses,activity:a,band:b,safetyFailed,safetyPassed:safetyFailed.length===0&&b.liquidityUsd>=18000,eligible:Boolean(complete||exploratory)&&safetyFailed.length===0&&b.liquidityUsd>=18000};
});
console.log(JSON.stringify({evaluations:result.length,uniqueTokens:new Set(result.map(x=>x.tokenAddress)).size,safetyPassed:result.filter(x=>x.safetyPassed).length,safetyPassedByClosestMisses:Object.fromEntries([0,1,2,3,4,5].map(n=>[n,result.filter(x=>x.safetyPassed&&x.closestMisses===n).length])),safetyPassedRows:result.filter(x=>x.safetyPassed),profileMatches:result.filter(x=>x.profile!=="NONE").length,estimatedEligibleEvaluations:result.filter(x=>x.eligible).length,estimatedEligibleTokens:new Set(result.filter(x=>x.eligible).map(x=>x.tokenAddress)).size,byProfile:Object.fromEntries([...new Set(result.map(x=>x.profile))].map(profile=>[profile,result.filter(x=>x.profile===profile).length])),matches:result.filter(x=>x.profile!=="NONE"),eligible:result.filter(x=>x.eligible)},null,2));
await prisma.$disconnect();
