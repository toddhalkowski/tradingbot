import { getPaperTradingConfig } from "../../config/paperTradingConfig.js";
import { paperAccountRepository } from "../../db/repositories/paperAccountRepository.js";
import { buySignalRepository } from "../../db/repositories/buySignalRepository.js";
import { paperFillRepository } from "../../db/repositories/paperFillRepository.js";
import { paperOrderRepository } from "../../db/repositories/paperOrderRepository.js";
import { paperPositionRepository } from "../../db/repositories/paperPositionRepository.js";
import { paperSellPlanService } from "./paperSellPlanService.js";
import { paperTradeEventService } from "./paperTradeEventService.js";
import { paperTradeNotificationService } from "./paperTradeNotificationService.js";
import { simulatePaperSellFill } from "./paperFillSimulator.js";
import { realizedSellPnl } from "./paperPnlService.js";
import { assertPaperTradingOnly } from "./paperTradingGuard.js";
import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";
import { logger } from "../../utils/logger.js";
import { strategyLearningService } from "../learning/strategyLearningService.js";

export type PaperSellDecision = {
  shouldSell: boolean;
  sellPercent: number;
  sellReason: string;
  urgency: "low" | "medium" | "high" | "emergency";
  explanation: string;
  triggerData?: Record<string, unknown>;
};

export const paperSellExecutionService = {
  async executeSell(input: { positionId: string; pair: NormalizedDexPair; decision: PaperSellDecision }) {
    assertPaperTradingOnly();
    if (!input.decision.shouldSell || input.decision.sellPercent <= 0) return { status: "held", decision: input.decision };
    const config = getPaperTradingConfig();
    const position = await paperPositionRepository.findPaperTradingById(input.positionId);
    if (!position) throw new Error("Paper position not found.");
    if (!["OPEN", "PARTIALLY_CLOSED"].includes(position.status)) throw new Error("Cannot paper-sell a closed position.");
    const sellPercent = Math.min(Math.max(input.decision.sellPercent, 1), 100);
    const soldTokenAmount = position.remainingTokenAmount * (sellPercent / 100);
    if (soldTokenAmount <= 0) throw new Error("Cannot paper-sell zero tokens.");
    const fill = simulatePaperSellFill(input.pair, soldTokenAmount, config);
    const pnl = realizedSellPnl({
      soldTokenAmount,
      fillPriceUsd: fill.fillPriceUsd,
      averageEntryPriceUsd: position.averageEntryPriceUsd,
      feeUsd: fill.feeUsd
    });
    const remainingTokenAmount = Math.max(0, position.remainingTokenAmount - soldTokenAmount);
    const remainingPositionSizeUsd = remainingTokenAmount * input.pair.priceUsd!;
    const isClosed = remainingTokenAmount <= position.initialTokenAmount * 0.000001 || sellPercent >= 99.9;
    const status = isClosed
      ? input.decision.sellReason === "STOP_LOSS" ? "STOPPED_OUT"
        : input.decision.sellReason === "LIQUIDITY_COLLAPSE" ? "EMERGENCY_CLOSED"
          : input.decision.sellReason.startsWith("TAKE_PROFIT") ? "TAKE_PROFIT_CLOSED"
            : "CLOSED"
      : "PARTIALLY_CLOSED";

    const order = await paperOrderRepository.createPending({
      paperAccountId: position.paperAccountId!,
      positionId: position.id,
      buySignalId: position.buySignalId,
      chainId: position.chainId,
      tokenAddress: position.tokenAddress,
      pairAddress: position.pairAddress,
      tokenName: position.tokenName,
      tokenSymbol: position.tokenSymbol,
      side: "SELL",
      orderType: input.decision.sellReason.startsWith("TAKE_PROFIT") ? "PAPER_TAKE_PROFIT" :
        input.decision.sellReason === "STOP_LOSS" ? "PAPER_STOP_LOSS" :
          input.decision.sellReason === "LIQUIDITY_COLLAPSE" ? "PAPER_EMERGENCY_EXIT" :
            input.decision.sellReason === "TIME_EXIT" ? "PAPER_TIME_EXIT" : "PAPER_MARKET",
      requestedSizeUsd: fill.notionalUsd,
      marketPriceUsd: input.pair.priceUsd,
      strategyReason: input.decision.explanation
    });
    const filledOrder = await paperOrderRepository.markFilled({
      id: order.id,
      positionId: position.id,
      marketPriceUsd: fill.marketPriceUsd,
      fillPriceUsd: fill.fillPriceUsd,
      slippageBps: fill.slippageBps,
      feeUsd: fill.feeUsd,
      filledSizeUsd: fill.notionalUsd,
      filledTokenAmount: fill.tokenAmount
    });
    await paperFillRepository.create({
      paperOrderId: order.id,
      paperPositionId: position.id,
      side: "SELL",
      fillPriceUsd: fill.fillPriceUsd,
      fillSizeUsd: fill.notionalUsd,
      fillTokenAmount: fill.tokenAmount,
      feeUsd: fill.feeUsd,
      slippageBps: fill.slippageBps,
      marketPriceUsd: fill.marketPriceUsd,
      marketSnapshotJson: input.pair.rawPayload
    });
    const updated = await paperPositionRepository.applyPaperSell({
      id: position.id,
      remainingTokenAmount,
      remainingPositionSizeUsd,
      realizedPnlUsd: pnl.pnlUsd,
      realizedPnlPercent: pnl.pnlPercent,
      currentPriceUsd: input.pair.priceUsd!,
      status,
      exitReason: input.decision.sellReason
    });
    if (input.decision.sellReason === "TAKE_PROFIT_1") await paperSellPlanService.markTakeProfitHit(position.id, 1);
    if (input.decision.sellReason === "TAKE_PROFIT_2") await paperSellPlanService.markTakeProfitHit(position.id, 2);
    if (input.decision.sellReason === "TAKE_PROFIT_3") await paperSellPlanService.markTakeProfitHit(position.id, 3);
    await Promise.all([
      paperTradeEventService.create({
        paperPositionId: position.id,
        paperOrderId: order.id,
        eventType: isClosed ? "PAPER_FINAL_SELL_FILLED" : "PAPER_PARTIAL_SELL_FILLED",
        title: isClosed ? "Paper position closed" : "Paper partial sell filled",
        message: input.decision.explanation,
        priceUsd: fill.fillPriceUsd,
        pnlUsd: pnl.pnlUsd,
        pnlPercent: pnl.pnlPercent,
        tokenAmount: soldTokenAmount,
        positionSizeUsd: fill.notionalUsd,
        metadataJson: input.decision.triggerData ?? {}
      }),
      paperTradeNotificationService.sendPaperSellFilled({
        tokenSymbol: position.tokenSymbol,
        tokenName: position.tokenName,
        dexScreenerUrl: position.dexScreenerUrl,
        reason: input.decision.sellReason,
        soldPercent: sellPercent,
        fillPriceUsd: fill.fillPriceUsd,
        realizedPnlUsd: pnl.pnlUsd,
        realizedPnlPercent: pnl.pnlPercent,
        remainingPercent: updated ? (updated.remainingTokenAmount / Math.max(updated.initialTokenAmount, 1)) * 100 : 0,
        entryPriceUsd: position.averageEntryPriceUsd,
        currentPriceUsd: input.pair.priceUsd!,
        maxGainPercent: position.maxGainPercent
      })
    ]);
    if (position.paperAccountId) await paperAccountRepository.recalculate(position.paperAccountId);
    if (isClosed && position.buySignalId) {
      await buySignalRepository.updatePaperTradeStatus({ id: position.buySignalId, status: "PAPER_CLOSED", paperPositionId: position.id });
    }
    logger.info("[PAPER_SELL_FILLED]", { positionId: position.id, reason: input.decision.sellReason, status });
    if (isClosed) {
      logger.info("[PAPER_POSITION_CLOSED]", { positionId: position.id, reason: input.decision.sellReason });
      void strategyLearningService.analyzeTrade(position.id).catch((error) => {
        logger.warn("[POST_TRADE_LEARNING_FAILED]", { positionId: position.id, error: error instanceof Error ? error.message : "Unknown learning error" });
      });
    }
    return { status: "filled", order: filledOrder, position: updated, fill, pnl };
  }
};
