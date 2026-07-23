import { getPaperTradingConfig } from "../../config/paperTradingConfig.js";
import { buySignalRepository } from "../../db/repositories/buySignalRepository.js";
import { paperFillRepository } from "../../db/repositories/paperFillRepository.js";
import { paperOrderRepository } from "../../db/repositories/paperOrderRepository.js";
import { paperPositionRepository } from "../../db/repositories/paperPositionRepository.js";
import { paperAccountRepository } from "../../db/repositories/paperAccountRepository.js";
import { logger } from "../../utils/logger.js";
import { tokenEnrichmentService } from "../tokenEnrichmentService.js";
import { simulatePaperBuyFill } from "./paperFillSimulator.js";
import { paperAccountService } from "./paperAccountService.js";
import { paperRiskService } from "./paperRiskService.js";
import { paperSellPlanService } from "./paperSellPlanService.js";
import { paperTradeEventService } from "./paperTradeEventService.js";
import { paperTradeNotificationService } from "./paperTradeNotificationService.js";
import { assertPaperTradingOnly } from "./paperTradingGuard.js";
import { strategyConfigVersionService } from "../learning/strategyConfigVersionService.js";
import { tradeFeatureSnapshotService } from "../learning/tradeFeatureSnapshotService.js";
import { calculatePaperPositionUsd } from "../buyStrategy/positionSizingService.js";

export const paperBuyExecutionService = {
  async processBuySignal(buySignalId: string) {
    const startedAt = Date.now();
    const config = getPaperTradingConfig();
    assertPaperTradingOnly();

    const signal = await buySignalRepository.find(buySignalId);
    if (!signal) throw new Error("Buy signal not found.");
    logger.info("[PAPER_BUY_SIGNAL_RECEIVED]", { buySignalId, recommendation: signal.recommendation, tokenAddress: signal.tokenAddress });

    if (signal.paperTradeStatus === "PAPER_BOUGHT") {
      return { status: "skipped", reason: "Buy signal already paper bought.", signal };
    }
    if (config.requireSmartWalletConfirmation && signal.smartWalletConfirmationLevel === "none") {
      return { status: "skipped", reason: "Paper buy requires confirmation from a qualified tracked wallet.", signal };
    }
    const meetsPaperScore = signal.recommendation !== "REJECTED_RISK" && signal.buyScore >= config.minBuyScore;
    if (signal.recommendation !== "BUY_NOW" && !(config.buyStrongWatchEnabled && signal.recommendation === "STRONG_WATCH") && !meetsPaperScore) {
      return { status: "skipped", reason: `Paper buys require a non-rejected score of at least ${config.minBuyScore}.`, signal };
    }

    await buySignalRepository.updatePaperTradeStatus({ id: signal.id, status: "QUEUED" });
    const account = await paperAccountService.getOrCreateDefaultAccount();
    const pair = await tokenEnrichmentService.enrichToken(signal.chainId, signal.tokenAddress);
    if (!pair) {
      await buySignalRepository.updatePaperTradeStatus({ id: signal.id, status: "PAPER_REJECTED" });
      await paperTradeEventService.create({
        eventType: "PAPER_BUY_REJECTED",
        title: "Paper buy rejected",
        message: "No fresh DEX Screener pair data was available.",
        metadataJson: { buySignalId: signal.id, tokenAddress: signal.tokenAddress }
      });
      return { status: "rejected", reason: "No fresh DEX Screener pair data was available." };
    }

    const requestedSize = calculatePaperPositionUsd({
      buyScore: signal.buyScore,
      riskLevel: signal.riskLevel,
      liquidityUsd: pair.liquidityUsd,
      smartWalletConfirmationLevel: signal.smartWalletConfirmationLevel,
      minPositionUsd: config.minPositionUsd,
      basePositionUsd: config.basePositionUsd,
      maxPositionUsd: config.maxPositionUsd
    });
    const order = await paperOrderRepository.createPending({
      paperAccountId: account.id,
      buySignalId: signal.id,
      chainId: pair.chainId,
      tokenAddress: pair.tokenAddress,
      pairAddress: pair.pairAddress,
      tokenName: pair.tokenName,
      tokenSymbol: pair.tokenSymbol,
      side: "BUY",
      orderType: "PAPER_MARKET",
      requestedSizeUsd: requestedSize,
      marketPriceUsd: pair.priceUsd,
      strategyReason: `${signal.recommendation} ${signal.setupType}`
    });

    const risk = await paperRiskService.checkBuy({
      accountId: account.id,
      tokenAddress: pair.tokenAddress,
      liquidityUsd: pair.liquidityUsd,
      positionSizeUsd: requestedSize,
      cashBalanceUsd: account.cashBalanceUsd,
      config
    });
    if (!risk.passed) {
      await Promise.all([
        paperOrderRepository.markRejected(order.id, risk.reason ?? "Paper risk check failed."),
        buySignalRepository.updatePaperTradeStatus({ id: signal.id, status: "PAPER_REJECTED" }),
        paperTradeEventService.create({
          paperOrderId: order.id,
          eventType: "PAPER_BUY_REJECTED",
          title: "Paper buy rejected",
          message: risk.reason ?? "Paper risk check failed.",
          priceUsd: pair.priceUsd,
          metadataJson: { buySignalId: signal.id, tokenAddress: pair.tokenAddress }
        })
      ]);
      logger.warn("[PAPER_BUY_RISK_CHECK_FAILED]", { buySignalId, reason: risk.reason });
      return { status: "rejected", reason: risk.reason };
    }

    logger.info("[PAPER_BUY_RISK_CHECK_PASSED]", { buySignalId, requestedSize });
    const fill = simulatePaperBuyFill(pair, requestedSize, config);
    const strategyConfigVersion = await strategyConfigVersionService.active();
    const position = await paperPositionRepository.createPaperTradingPosition({
      paperAccountId: account.id,
      buySignalId: signal.id,
      chainId: pair.chainId,
      dexId: pair.dexId ?? null,
      tokenAddress: pair.tokenAddress,
      pairAddress: pair.pairAddress,
      tokenName: pair.tokenName,
      tokenSymbol: pair.tokenSymbol,
      dexScreenerUrl: pair.dexScreenerUrl ?? null,
      entryPriceUsd: fill.fillPriceUsd,
      tokenAmount: fill.tokenAmount,
      positionSizeUsd: fill.notionalUsd,
      marketCap: pair.marketCap ?? pair.fdv,
      liquidityUsd: pair.liquidityUsd,
      volume1h: pair.volume1h
    });
    if (!position) throw new Error("Paper position was not created.");

    const [filledOrder, sellPlan] = await Promise.all([
      paperOrderRepository.markFilled({
        id: order.id,
        positionId: position.id,
        marketPriceUsd: fill.marketPriceUsd,
        fillPriceUsd: fill.fillPriceUsd,
        slippageBps: fill.slippageBps,
        feeUsd: fill.feeUsd,
        filledSizeUsd: fill.notionalUsd,
        filledTokenAmount: fill.tokenAmount
      }),
      paperSellPlanService.create(position.id, config)
    ]);

    await paperFillRepository.create({
      paperOrderId: order.id,
      paperPositionId: position.id,
      side: "BUY",
      fillPriceUsd: fill.fillPriceUsd,
      fillSizeUsd: fill.notionalUsd,
      fillTokenAmount: fill.tokenAmount,
      feeUsd: fill.feeUsd,
      slippageBps: fill.slippageBps,
      marketPriceUsd: fill.marketPriceUsd,
      marketSnapshotJson: pair.rawPayload
    });

    await tradeFeatureSnapshotService.recordEntrySnapshot({
      paperPositionId: position.id,
      buySignalId: signal.id,
      tokenAddress: pair.tokenAddress,
      pairAddress: pair.pairAddress,
      pair,
      strategyConfigVersionId: strategyConfigVersion.id
    });

    await Promise.all([
      buySignalRepository.updatePaperTradeStatus({ id: signal.id, status: "PAPER_BOUGHT", paperPositionId: position.id }),
      paperTradeEventService.create({
        paperPositionId: position.id,
        paperOrderId: order.id,
        eventType: "PAPER_BUY_FILLED",
        title: "Paper buy filled",
        message: "Simulated paper buy filled from live DEX Screener market data. No real funds used.",
        priceUsd: fill.fillPriceUsd,
        tokenAmount: fill.tokenAmount,
        positionSizeUsd: fill.notionalUsd,
        metadataJson: { buySignalId: signal.id, slippageBps: fill.slippageBps, feeUsd: fill.feeUsd }
      }),
      paperTradeNotificationService.sendPaperBuyFilled({
        tokenSymbol: pair.tokenSymbol,
        tokenName: pair.tokenName,
        tokenAddress: pair.tokenAddress,
        dexScreenerUrl: pair.dexScreenerUrl,
        sizeUsd: fill.notionalUsd,
        fillPriceUsd: fill.fillPriceUsd,
        tokenAmount: fill.tokenAmount,
        recommendation: signal.recommendation,
        buyScore: signal.buyScore,
        setupType: signal.setupType,
        marketCap: pair.marketCap ?? pair.fdv,
        liquidityUsd: pair.liquidityUsd,
        volume1h: pair.volume1h,
        stopLossPercent: sellPlan?.stopLossPercent ?? config.stopLossPercent,
        tp1Multiple: sellPlan?.takeProfit1Multiple ?? config.tp1Multiple,
        tp1SellPercent: sellPlan?.takeProfit1SellPercent ?? config.tp1SellPercent,
        tp2Multiple: sellPlan?.takeProfit2Multiple ?? config.tp2Multiple,
        tp2SellPercent: sellPlan?.takeProfit2SellPercent ?? config.tp2SellPercent,
        tp3Multiple: sellPlan?.takeProfit3Multiple ?? config.tp3Multiple,
        tp3SellPercent: sellPlan?.takeProfit3SellPercent ?? config.tp3SellPercent,
        moonbagPercent: sellPlan?.moonbagPercent ?? config.moonbagPercent
      })
    ]);

    await paperAccountRepository.recalculate(account.id);
    logger.info("[PAPER_BUY_FILLED]", { buySignalId, positionId: position.id, latencyMs: Date.now() - startedAt });
    logger.info("[PAPER_POSITION_OPENED]", { positionId: position.id, tokenAddress: pair.tokenAddress });
    return { status: "filled", order: filledOrder, position, fill };
  }
};
