import { backtestSellStrategyService } from "../services/backtestSellStrategy.js";
import { logger } from "../utils/logger.js";

export async function runPaperSellBacktestWorkerOnce() {
  try {
    const run = await backtestSellStrategyService.createAndRun();
    logger.info("[PAPER_SELL_BACKTEST_COMPLETE]", { runId: run?.id, status: run?.status });
    return run;
  } catch (error) {
    logger.error("[PAPER_SELL_BACKTEST_ERROR]", {
      error: error instanceof Error ? error.message : "Unknown backtest error"
    });
    throw error;
  }
}
