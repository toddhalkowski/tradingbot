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
import { positionMarketTimelineRepository } from "../../db/repositories/positionMarketTimelineRepository.js";
import { env } from "../../config/env.js";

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
      v3PaperEntriesEnabled: env.enableV3PaperEntries,
      v3Status: env.enableV3PaperEntries ? "ACTIVE" : "RETIRED_CONTROL",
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

  async orders() {
    const account = await paperAccountService.getOrCreateDefaultAccount();
    return paperOrderRepository.list(150, account.id);
  },

  async positions() {
    const account = await paperAccountService.getOrCreateDefaultAccount();
    const [open, closed] = await Promise.all([
      paperPositionRepository.listPaperTrading({ status: "open", limit: 200, paperAccountId: account.id }),
      paperPositionRepository.listPaperTrading({ status: "closed", limit: 200, paperAccountId: account.id })
    ]);
    return { open, closed };
  },

  async positionDetail(id: string) {
    const [position, fills, events, marketTimeline] = await Promise.all([
      paperPositionRepository.findPaperTradingById(id),
      paperFillRepository.listForPosition(id),
      paperTradeEventRepository.list({ positionId: id, limit: 100 }),
      positionMarketTimelineRepository.list(id)
    ]);
    return { position, fills, events, marketTimeline };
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
    const expired = await buySignalRepository.expireStalePending(3);
    const signals = await buySignalRepository.listUnprocessedBuyNow(limit, 3);
    const results = [];
    for (const signal of signals) {
      results.push(await paperBuyExecutionService.processBuySignal(signal.id).catch((error) => ({
        status: "error",
        buySignalId: signal.id,
        error: error instanceof Error ? error.message : "Unknown paper buy error"
      })));
    }
    return { processed: results.length, expired, results };
  },

  async refreshMetrics() {
    return paperTradeMetricsService.refreshToday();
  }
};
