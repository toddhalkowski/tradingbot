import { env } from "../config/env.js";
import { coinIngestionService } from "../services/coinIngestionService.js";

let started = false;
let running = false;

async function runIngestionPass() {
  if (running) {
    console.warn("Coin ingestion skipped because the previous pass is still running.");
    return;
  }

  running = true;
  try {
    const summary = await coinIngestionService.ingestTrendingCoinsFromDexScreener();
    console.info(
      `Coin ingestion completed. Considered ${summary.considered}, stored ${summary.stored}, skipped ${summary.skipped}, price history rows ${summary.priceHistoryRows}, errors ${summary.errors}.`
    );
  } catch (error) {
    console.error(error instanceof Error ? `Coin ingestion job failed: ${error.message}` : "Coin ingestion job failed.");
  } finally {
    running = false;
  }
}

export function startCoinIngestionJob() {
  if (started) return;
  started = true;

  void runIngestionPass();
  setInterval(() => {
    void runIngestionPass();
  }, env.dexScreenerIngestionIntervalMs);
}
