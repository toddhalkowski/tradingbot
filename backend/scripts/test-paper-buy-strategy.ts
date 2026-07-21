import { buyStrategyService } from "../src/services/buyStrategy/buyStrategyService.js";

const result = await buyStrategyService.runCurrentCandidates();

const signals = result.signals;
const metrics = {
  numberOfSignals: signals.length,
  buyNowSignals: signals.filter((signal) => signal.recommendation === "BUY_NOW").length,
  averageScore: signals.length ? signals.reduce((sum, signal) => sum + signal.buyScore, 0) / signals.length : 0,
  simulatedEntries: signals.filter((signal) => Boolean(signal.paperTrade)).length,
  note: "Paper mode only. No real buys were executed."
};

console.log(JSON.stringify({ run: result.run, metrics }, null, 2));
console.log("✅ Paper buy strategy run completed");
