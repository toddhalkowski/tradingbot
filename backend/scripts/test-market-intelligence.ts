import { fixturePair } from "./test-buy-fixtures.js";
import {
  observeMarketIntelligence,
  resetMarketIntelligence
} from "../src/services/buyStrategy/marketIntelligenceService.js";

const start = Date.now();

resetMarketIntelligence();
const warming = observeMarketIntelligence(fixturePair({
  tokenAddress: "TemporalBreakout111111111111111111111111111",
  priceUsd: 0.00001,
  liquidityUsd: 50_000,
  volume5m: 2_000,
  buys5m: 18,
  sells5m: 12
}), start);

const breakout = observeMarketIntelligence(fixturePair({
  tokenAddress: "TemporalBreakout111111111111111111111111111",
  priceUsd: 0.0000105,
  liquidityUsd: 53_000,
  volume5m: 3_200,
  buys5m: 30,
  sells5m: 12
}), start + 3 * 60_000);

if (warming.regime !== "WARMING_UP") throw new Error(`Expected warmup, received ${warming.regime}.`);
if (breakout.regime !== "BREAKOUT") throw new Error(`Expected breakout, received ${breakout.regime}.`);
if (!breakout.recognizedDynamicSetup || breakout.scoreAdjustment <= 0) {
  throw new Error("Expected breakout to create a positive recognized dynamic setup.");
}
if (breakout.recentObservations?.length !== 2 || breakout.recentObservationSpanMinutes !== 3) {
  throw new Error("Expected the exact decision-time observation sequence and span to remain replayable.");
}

const duplicateWindow = observeMarketIntelligence(fixturePair({
  tokenAddress: "TemporalBreakout111111111111111111111111111",
  priceUsd: 0.0000106,
  liquidityUsd: 53_100,
  volume5m: 3_250,
  buys5m: 31,
  sells5m: 12
}), start + 3 * 60_000 + 20_000);
if (duplicateWindow.recentObservations?.length !== 2) {
  throw new Error("Repeated evaluations inside one two-minute window must not count as independent confirmation snapshots.");
}
if (breakout.recentObservations.at(-1)?.priceUsd !== 0.0000105) {
  throw new Error("Expected the replayable observation sequence to contain the exact current quote.");
}

resetMarketIntelligence();
let scheduled = observeMarketIntelligence(fixturePair({
  tokenAddress: "ScheduledCadence11111111111111111111111111"
}), start);
for (let index = 1; index <= 6; index += 1) {
  scheduled = observeMarketIntelligence(fixturePair({
    tokenAddress: "ScheduledCadence11111111111111111111111111",
    priceUsd: 0.00001 + index * 0.0000001
  }), start + index * 90_000);
}
if (scheduled.recentWindowSampleCount !== 4 || (scheduled.recentObservationSpanMinutes ?? 0) < 8) {
  throw new Error("A normal 90-second worker cadence must still accumulate four independent confirmation windows.");
}

resetMarketIntelligence();
observeMarketIntelligence(fixturePair({
  tokenAddress: "LiquidityCollapse11111111111111111111111111",
  liquidityUsd: 60_000
}), start);
const collapse = observeMarketIntelligence(fixturePair({
  tokenAddress: "LiquidityCollapse11111111111111111111111111",
  liquidityUsd: 42_000
}), start + 3 * 60_000);
if (collapse.regime !== "LIQUIDITY_COLLAPSE" || collapse.scoreAdjustment >= 0) {
  throw new Error("Expected rapidly falling liquidity to produce a strongly negative regime.");
}

resetMarketIntelligence();
const suspicious = observeMarketIntelligence(fixturePair({
  tokenAddress: "WashFlow111111111111111111111111111111111",
  volume5m: 500,
  buys5m: 30,
  sells5m: 1
}), start);
if (suspicious.flowQuality !== "suspicious") {
  throw new Error("Expected tiny, extremely one-sided transactions to be marked suspicious.");
}

console.log("✅ Rolling market intelligence classifies breakout, collapse, and suspicious flow");
