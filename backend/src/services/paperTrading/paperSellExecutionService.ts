import { paperAccountRepository } from "../../db/repositories/paperAccountRepository.js";
import { buySignalRepository } from "../../db/repositories/buySignalRepository.js";
import { paperFillRepository } from "../../db/repositories/paperFillRepository.js";
import { paperOrderRepository } from "../../db/repositories/paperOrderRepository.js";
import { paperPositionRepository } from "../../db/repositories/paperPositionRepository.js";
import { paperSellPlanService } from "./paperSellPlanService.js";
import { paperTradeEventService } from "./paperTradeEventService.js";
import { formatPaperSellFilled, resolvePaperNotificationStrategyLabel, type PaperSellNotificationInput } from "./paperTradeNotificationService.js";
import { simulatePaperSellFill } from "./paperFillSimulator.js";
import { cumulativeRealizedReturnPercent, realizedSellPnl } from "./paperPnlService.js";
import { assertPaperTradingOnly } from "./paperTradingGuard.js";
import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";
import { logger } from "../../utils/logger.js";
import { positionMarketTimelineRepository } from "../../db/repositories/positionMarketTimelineRepository.js";
import { strategyLearningService } from "../learning/strategyLearningService.js";
import { strategyRuntimeConfigService } from "../learning/strategyRuntimeConfigService.js";

export type PaperSellDecision = {
  shouldSell: boolean;
  sellPercent: number;
  sellReason: string;
  urgency: "low" | "medium" | "high" | "emergency";
  explanation: string;
  triggerData?: Record<string, unknown>;
};

export function resolvePaperSellNotificationSummary(input: {
  requestedSellPercent: number;
  fillRatio: number;
  isClosed: boolean;
  priorRealizedPnlUsd: number;
  fillRealizedPnlUsd: number;
  fillRealizedPnlPercent: number;
  initialPositionSizeUsd: number;
}) {
  const finalFullExit = input.requestedSellPercent >= 100 && input.isClosed;
  const cumulativePnlUsd = input.priorRealizedPnlUsd + input.fillRealizedPnlUsd;
  return {
    // A partial fill while attempting a full liquidation is execution telemetry,
    // not a separate user-facing exit. Notify once when liquidation completes.
    shouldNotify: input.requestedSellPercent < 100 || input.isClosed,
    realizedPnlUsd: finalFullExit ? cumulativePnlUsd : input.fillRealizedPnlUsd,
    realizedPnlPercent: finalFullExit && input.initialPositionSizeUsd > 0
      ? cumulativePnlUsd / input.initialPositionSizeUsd * 100
      : input.fillRealizedPnlPercent,
    soldPercent: finalFullExit ? 100 : input.requestedSellPercent * input.fillRatio
  };
}

export const paperSellExecutionService = {
  async executeSell(input: { positionId: string; pair: NormalizedDexPair; decision: PaperSellDecision }) {
    assertPaperTradingOnly();
    if (!input.decision.shouldSell || input.decision.sellPercent <= 0) return { status: "held", decision: input.decision };
    const config = (await strategyRuntimeConfigService.resolve()).paperTrading;
    const position = await paperPositionRepository.findPaperTradingById(input.positionId);
    if (!position) throw new Error("Paper position not found.");
    if (!["OPEN", "PARTIALLY_CLOSED"].includes(position.status)) throw new Error("Cannot paper-sell a closed position.");
    const sellPercent = Math.min(Math.max(input.decision.sellPercent, 1), 100);
    const requestedTokenAmount = position.remainingTokenAmount * (sellPercent / 100);
    if (requestedTokenAmount <= 0) throw new Error("Cannot paper-sell zero tokens.");
    const fill = simulatePaperSellFill(input.pair, requestedTokenAmount, config, {
      seed: `${position.id}:${input.decision.sellReason}`,
      referenceLiquidityUsd: position.entryLiquidityUsd,
      urgency: input.decision.urgency
    });
    const soldTokenAmount = fill.tokenAmount;
    const pnl = realizedSellPnl({
      soldTokenAmount,
      fillPriceUsd: fill.fillPriceUsd,
      averageEntryPriceUsd: position.averageEntryPriceUsd,
      feeUsd: fill.feeUsd
    });
    const remainingTokenAmount = Math.max(0, position.remainingTokenAmount - soldTokenAmount);
    const remainingPositionSizeUsd = remainingTokenAmount * input.pair.priceUsd!;
    const cumulativeReturnPercent = cumulativeRealizedReturnPercent({
      priorRealizedPnlUsd: position.realizedPnlUsd,
      newRealizedPnlUsd: pnl.pnlUsd,
      initialPositionSizeUsd: position.initialPositionSizeUsd
    });
    const isClosed = remainingTokenAmount <= position.initialTokenAmount * 0.000001;
    const persistedRemainingTokenAmount = isClosed ? 0 : remainingTokenAmount;
    const persistedRemainingPositionSizeUsd = isClosed ? 0 : remainingPositionSizeUsd;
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
      requestedSizeUsd: requestedTokenAmount * (input.pair.priceUsd ?? 0),
      marketPriceUsd: input.pair.priceUsd,
      strategyReason: input.decision.explanation
    });
    if (fill.status === "FAILED" || fill.status === "REJECTED_STALE" || fill.tokenAmount <= 0) {
      await Promise.all([
        paperOrderRepository.markRejected(order.id, fill.failureReason ?? "Simulated paper sell execution failed.", {
          fillRatio: fill.fillRatio,
          quoteAgeMs: fill.quoteAgeMs,
          priceImpactBps: fill.priceImpactBps,
          networkFeeUsd: fill.networkFeeUsd,
          routingFeeUsd: fill.routingFeeUsd,
          details: fill
        }),
        paperTradeEventService.create({
          paperPositionId: position.id,
          paperOrderId: order.id,
          eventType: fill.status === "REJECTED_STALE" ? "PAPER_SELL_STALE_QUOTE" : "PAPER_SELL_FILL_FAILED",
          title: "Paper sell not filled",
          message: fill.failureReason ?? "The position could not be exited through the simulated route.",
          priceUsd: input.pair.priceUsd,
          metadataJson: { decision: input.decision, execution: fill }
        })
      ]);
      logger.warn("[PAPER_SELL_NOT_FILLED]", { positionId: position.id, reason: fill.failureReason, executionStatus: fill.status });
      return { status: "not_filled", order, position, fill, decision: input.decision };
    }
    const filledOrder = await paperOrderRepository.markFilled({
      id: order.id,
      positionId: position.id,
      marketPriceUsd: fill.marketPriceUsd,
      fillPriceUsd: fill.fillPriceUsd,
      slippageBps: fill.slippageBps,
      feeUsd: fill.feeUsd,
      filledSizeUsd: fill.notionalUsd,
      filledTokenAmount: fill.tokenAmount,
      status: fill.status === "PARTIAL" ? "PARTIALLY_FILLED" : "FILLED",
      fillRatio: fill.fillRatio,
      quoteAgeMs: fill.quoteAgeMs,
      priceImpactBps: fill.priceImpactBps,
      networkFeeUsd: fill.networkFeeUsd,
      routingFeeUsd: fill.routingFeeUsd,
      executionDetailsJson: fill
    });
    const notificationSummary = resolvePaperSellNotificationSummary({
      requestedSellPercent: sellPercent,
      fillRatio: fill.fillRatio,
      isClosed,
      priorRealizedPnlUsd: position.realizedPnlUsd,
      fillRealizedPnlUsd: pnl.pnlUsd,
      fillRealizedPnlPercent: pnl.pnlPercent,
      initialPositionSizeUsd: position.initialPositionSizeUsd
    });
    const [notificationAccount, persistedSellPlan] = await Promise.all([
      position.paperAccountId ? paperAccountRepository.getById(position.paperAccountId) : null,
      paperSellPlanService.get(position.id)
    ]);
    const sellNotification: PaperSellNotificationInput = {
      strategyLane: position.strategyLane === "V8" ? "V8" : position.strategyLane === "V5" ? "V5" : "V3",
      strategyVersionLabel: resolvePaperNotificationStrategyLabel({
        strategyLane: position.strategyLane === "V8" ? "V8" : position.strategyLane === "V5" ? "V5" : "V3",
        paperAccountName: notificationAccount?.name
      }),
      exitTemplateName: persistedSellPlan?.exitTemplateName,
      tokenSymbol: position.tokenSymbol, tokenName: position.tokenName,
      dexScreenerUrl: position.dexScreenerUrl, reason: input.decision.sellReason,
      soldPercent: notificationSummary.soldPercent, fillPriceUsd: fill.fillPriceUsd,
      realizedPnlUsd: notificationSummary.realizedPnlUsd,
      realizedPnlPercent: notificationSummary.realizedPnlPercent,
      remainingPercent: (persistedRemainingTokenAmount / Math.max(position.initialTokenAmount, 1)) * 100,
      entryPriceUsd: position.averageEntryPriceUsd, currentPriceUsd: input.pair.priceUsd!,
      maxGainPercent: position.maxGainPercent
    };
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
      marketSnapshotJson: input.pair.rawPayload,
      priceImpactBps: fill.priceImpactBps,
      networkFeeUsd: fill.networkFeeUsd,
      routingFeeUsd: fill.routingFeeUsd,
      fillRatio: fill.fillRatio,
      executionDetailsJson: fill,
      notificationOutbox: config.telegramEnabled && notificationSummary.shouldNotify ? {
        eventType: "PAPER_SELL_FILLED",
        dedupeKey: `paper-fill:${order.id}:sell`,
        message: formatPaperSellFilled(sellNotification),
        payloadJson: {
          tokenAddress: position.tokenAddress,
          side: "SELL",
          reason: input.decision.sellReason,
          strategy: sellNotification.strategyVersionLabel ?? sellNotification.strategyLane
        },
        paperOrderId: order.id,
        paperPositionId: position.id
      } : undefined
    });
    const updated = await paperPositionRepository.applyPaperSell({
      id: position.id,
      remainingTokenAmount: persistedRemainingTokenAmount,
      remainingPositionSizeUsd: persistedRemainingPositionSizeUsd,
      realizedPnlUsd: pnl.pnlUsd,
      realizedPnlPercent: cumulativeReturnPercent,
      currentPriceUsd: input.pair.priceUsd!,
      status,
      exitReason: input.decision.sellReason
    });
    await positionMarketTimelineRepository.append({
      paperPositionId: position.id,
      tokenAddress: position.tokenAddress,
      pairAddress: position.pairAddress,
      observedAt: new Date(),
      eventType: isClosed ? "FINAL_EXIT_FILL" : "PARTIAL_EXIT_FILL",
      marketSnapshot: {
        pair: input.pair,
        execution: fill,
        decision: input.decision,
        orderId: order.id
      },
      source: "paper_exit_fill",
      sourceObservationId: filledOrder.id
    });
    if (input.decision.sellReason === "TAKE_PROFIT_1") {
      await Promise.all([
        paperSellPlanService.markTakeProfitHit(position.id, 1),
        paperPositionRepository.markTp1Hit(position.id)
      ]);
    }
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
        metadataJson: { ...(input.decision.triggerData ?? {}), execution: fill }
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
