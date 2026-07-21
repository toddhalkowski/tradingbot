import { getPaperTradingConfig } from "../../config/paperTradingConfig.js";
import { buySignalRepository } from "../../db/repositories/buySignalRepository.js";
import { paperFillRepository } from "../../db/repositories/paperFillRepository.js";
import { paperOrderRepository } from "../../db/repositories/paperOrderRepository.js";
import { paperPositionRepository } from "../../db/repositories/paperPositionRepository.js";
import { paperTradeEventRepository } from "../../db/repositories/paperTradeEventRepository.js";
import { paperAccountService } from "./paperAccountService.js";
import { paperBuyExecutionService } from "./paperBuyExecutionService.js";
import { paperPositionMonitorService } from "./paperPositionMonitorService.js";
import { paperSellExecutionService } from "./paperSellExecutionService.js";
import { paperTradeMetricsService } from "./paperTradeMetricsService.js";
import { assertPaperTradingOnly } from "./paperTradingGuard.js";
import { tokenEnrichmentService } from "../tokenEnrichmentService.js";

export const paperTradingService = {
  async status() {
    const config = getPaperTradingConfig();
    const guardStatus = (() => {
      try {
        return assertPaperTradingOnly();
      } catch (error) {
        return { error: error instanceof Error ? error.message : "Paper guard failed." };
      }
    })();
    const summary = await paperAccountService.summary();
    const readinessTarget = config.readinessCompletedTrades;
    return {
      enabled: config.enabled,
      realTradingEnabled: config.realTradingEnabled,
      paperAutoBuyEnabled: config.autoBuyEnabled,
      paperAutoSellEnabled: config.autoSellEnabled,
      account: summary,
      openPositionsCount: summary.openPositionCount,
      readiness: {
        completedTrades: summary.closedPositionCount,
        targetCompletedTrades: readinessTarget,
        progressPercent: Math.min(100, Math.round((summary.closedPositionCount / readinessTarget) * 100)),
        eligibleForRealTradingReview: summary.closedPositionCount >= readinessTarget,
        message: summary.closedPositionCount >= readinessTarget
          ? "Paper-trade sample target reached. Manual review is required; real trading remains disabled."
          : `${readinessTarget - summary.closedPositionCount} more completed paper trades required before real-trading review.`
      },
      safetyGuardStatus: guardStatus,
      currentConfig: config
    };
  },

  account() {
    return paperAccountService.summary();
  },

  orders() {
    return paperOrderRepository.list(150);
  },

  async positions() {
    const [open, closed] = await Promise.all([
      paperPositionRepository.listPaperTrading({ status: "open", limit: 200 }),
      paperPositionRepository.listPaperTrading({ status: "closed", limit: 200 })
    ]);
    return { open, closed };
  },

  async positionDetail(id: string) {
    const [position, fills, events] = await Promise.all([
      paperPositionRepository.findPaperTradingById(id),
      paperFillRepository.listForPosition(id),
      paperTradeEventRepository.list({ positionId: id, limit: 100 })
    ]);
    return { position, fills, events };
  },

  events() {
    return paperTradeEventRepository.list({ limit: 150 });
  },

  async reset(confirm: string) {
    if (confirm !== "RESET_PAPER_TRADING") throw new Error("Reset confirmation did not match RESET_PAPER_TRADING.");
    assertPaperTradingOnly();
    return paperAccountService.reset();
  },

  processBuySignal(id: string) {
    return paperBuyExecutionService.processBuySignal(id);
  },

  checkPosition(id: string) {
    return paperPositionMonitorService.checkPosition(id);
  },

  async closePosition(id: string) {
    assertPaperTradingOnly();
    const position = await paperPositionRepository.findPaperTradingById(id);
    if (!position) throw new Error("Paper position not found.");
    const pair = await tokenEnrichmentService.enrichToken(position.chainId, position.tokenAddress);
    if (!pair || !pair.priceUsd) throw new Error("No fresh DEX Screener price for manual paper close.");
    return paperSellExecutionService.executeSell({
      positionId: id,
      pair,
      decision: {
        shouldSell: true,
        sellPercent: 100,
        sellReason: "MANUAL_PAPER_CLOSE",
        urgency: "medium",
        explanation: "Manual paper close requested. No real funds used."
      }
    });
  },

  async processPendingBuySignals(limit = 25) {
    const config = getPaperTradingConfig();
    if (!config.autoBuyEnabled) return { processed: 0, results: [], skipped: "Paper auto-buy disabled." };
    assertPaperTradingOnly();
    const signals = await buySignalRepository.listUnprocessedBuyNow(limit);
    const results = [];
    for (const signal of signals) {
      results.push(await paperBuyExecutionService.processBuySignal(signal.id).catch((error) => ({
        status: "error",
        buySignalId: signal.id,
        error: error instanceof Error ? error.message : "Unknown paper buy error"
      })));
    }
    return { processed: results.length, results };
  },

  async refreshMetrics() {
    return paperTradeMetricsService.refreshToday();
  }
};
