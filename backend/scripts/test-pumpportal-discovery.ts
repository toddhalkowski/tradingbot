import assert from "node:assert/strict";
import { parsePumpPortalDiscoveryEvent } from "../src/integrations/pumpPortal/pumpPortalTypes.js";
import { isPumpPortalV8Warmup, pumpPortalEventQuality, pumpPortalNewTokenCapacity, pumpPortalRetrySeconds } from "../src/workers/pumpPortalDiscoveryWorker.js";

const mint="DDqRBZQS8TtwdGtCfr8UinByTtWFeaUiRiY1tJwJpump";
assert.equal(parsePumpPortalDiscoveryEvent({mint,txType:"migration",signature:"sig"})?.eventType,"MIGRATION");
assert.equal(parsePumpPortalDiscoveryEvent({message:"subscription active"}),null);
assert.equal(isPumpPortalV8Warmup({marketCap:35_000,liquidity:7_000,volume5m:700,transactions5m:12,ageMinutes:30}),true);
assert.equal(isPumpPortalV8Warmup({marketCap:12_000,liquidity:3_000,volume5m:600,transactions5m:9,ageMinutes:8}),true);
assert.equal(isPumpPortalV8Warmup({marketCap:5_000,liquidity:5_000,volume5m:0,transactions5m:0,ageMinutes:30}),false);
assert.equal(isPumpPortalV8Warmup({marketCap:105_000,liquidity:20_000,volume5m:2_000,transactions5m:20,ageMinutes:30}),false);
assert.deepEqual(pumpPortalEventQuality({mintAddress:mint,eventType:"NEW_TOKEN",signature:null,receivedAt:new Date(),payload:{initialBuy:0.4,bondingCurveProgress:72,creator:"creator"}}),{
  marketCapSol:null,initialBuySol:0.4,bondingProgress:72,creator:"creator",credibleActivity:true
});
assert.equal(pumpPortalEventQuality({mintAddress:mint,eventType:"NEW_TOKEN",signature:null,receivedAt:new Date(),payload:{initialBuy:0.01}}).credibleActivity,false);
assert.equal(pumpPortalRetrySeconds("MIGRATION",0),15);
assert.equal(pumpPortalRetrySeconds("MIGRATION",4),240);
assert.equal(pumpPortalRetrySeconds("MIGRATION",10),600);
assert.equal(pumpPortalNewTokenCapacity(Array.from({length:30},()=>({attempts:0}))),0);
assert.equal(pumpPortalNewTokenCapacity(Array.from({length:30},()=>({attempts:2}))),5);
assert.equal(pumpPortalNewTokenCapacity(Array.from({length:27},()=>({attempts:1}))),5);
console.log("PumpPortal discovery tests passed.");
