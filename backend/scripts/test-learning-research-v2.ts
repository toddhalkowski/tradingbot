import assert from "node:assert/strict";
import { evaluateCashWeightedPortfolio } from "../src/services/learning/cashWeightedPortfolioService.js";
import { classifyLearningRegime } from "../src/services/learning/learningRegimeService.js";
import { trainMultiTargetEntryModels } from "../src/services/learning/multiTargetEntryModelService.js";

const cash = evaluateCashWeightedPortfolio([
  { positionId:"a",openedAt:new Date("2026-01-01T00:00:00Z"),closedAt:new Date("2026-01-01T00:10:00Z"),initialPositionSizeUsd:10,realizedPnlUsd:2,executionCostUsd:.2 },
  { positionId:"b",openedAt:new Date("2026-01-01T00:05:00Z"),closedAt:new Date("2026-01-01T00:20:00Z"),initialPositionSizeUsd:20,realizedPnlUsd:-1,executionCostUsd:.3 }
]);
assert.equal(cash.endingEquityUsd,251);
assert.equal(cash.maximumConcurrentPositions,2);
assert.equal(cash.totalExecutionCostUsd,.5);

const exactCash = evaluateCashWeightedPortfolio([
  { positionId:"partial",openedAt:new Date("2026-01-01T00:00:00Z"),closedAt:new Date("2026-01-01T00:20:00Z"),
    initialPositionSizeUsd:10,realizedPnlUsd:2,executionCostUsd:.3,fills:[
      {at:new Date("2026-01-01T00:00:00Z"),side:"BUY",fillSizeUsd:10,feeUsd:.1,networkFeeUsd:0,routingFeeUsd:0},
      {at:new Date("2026-01-01T00:10:00Z"),side:"SELL",fillSizeUsd:6,feeUsd:.1,networkFeeUsd:0,routingFeeUsd:0},
      {at:new Date("2026-01-01T00:20:00Z"),side:"SELL",fillSizeUsd:6,feeUsd:.1,networkFeeUsd:0,routingFeeUsd:0}
    ]}
]);
assert.equal(Math.round(exactCash.endingCashUsd*100)/100,251.7);
assert.equal(exactCash.exactFillTradeCount,1);

const constrained = evaluateCashWeightedPortfolio(Array.from({length:6},(_,index)=>({
  positionId:`limit-${index}`,openedAt:new Date(`2026-01-01T00:0${index}:00Z`),closedAt:new Date("2026-01-01T01:00:00Z"),
  initialPositionSizeUsd:20,realizedPnlUsd:0,executionCostUsd:0
})),250,{maximumOpenPositions:5,maximumExposureUsd:100});
assert.equal(constrained.completedTrades,5);
assert.equal(constrained.missedTradesCausedByPositionLimit,1);

const regime=classifyLearningRegime({solRegime:"RISK_ON",memeMarketRegime:"RISK_ON",pairAgeMinutes:30,priceChange5m:8,volumeAcceleration:1.2,buyPressure:.65,liquidityChangePercent:2});
assert.equal(regime.key,"SOL_RISK_ON:MEME_EXPANSION:FRESH_LAUNCH:BREAKOUT_ACCELERATION");

const rows=Array.from({length:50},(_,index)=>({
  paperPositionId:`00000000-0000-0000-0000-${String(index).padStart(12,"0")}`,
  createdAt:new Date(Date.UTC(2026,0,1,0,index)),finalReturnPercent:index%3===0?-25:index%2?10:-5,
  outcomeLabel:index%3===0?"LIQUIDITY_COLLAPSE":"CLOSED",maxGainPercent:15,maxDrawdownPercent:index%3===0?-30:-8,
  executionCostPercent:2,
  realizedPnlUsd:index%3===0?-5:index%2?2:-1,initialPositionSizeUsd:10,realisticExitability:index%3!==0,
  featuresJson:{buyScore:70+index%10,liquidityToMarketCapRatio:.2,volumeToLiquidityRatio5m:.1,
    buyPressure5m:.6,priceChange5m:index%12,rollingVolumeAcceleration:1,recentLiquidityChangePercent:0,
    actualUniqueParticipants5m:null,holderChange:null}
}));
const models=trainMultiTargetEntryModels(rows);
assert.equal(models.status,"RESEARCH_ONLY");
assert.equal(Object.keys((models as {models:Record<string,unknown>}).models).length,9);
console.log("Learning research v2 tests passed.");
