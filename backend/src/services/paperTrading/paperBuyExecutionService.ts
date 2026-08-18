import { buySignalRepository } from "../../db/repositories/buySignalRepository.js";
import { paperFillRepository } from "../../db/repositories/paperFillRepository.js";
import { paperOrderRepository } from "../../db/repositories/paperOrderRepository.js";
import { paperPositionRepository } from "../../db/repositories/paperPositionRepository.js";
import { paperAccountRepository } from "../../db/repositories/paperAccountRepository.js";
import { logger } from "../../utils/logger.js";

export function resolveLanePositionSize(input: {
  lane: "V3" | "V5" | "V8";
  scoreSizedPosition: number;
  suggestedPositionUsd: number | null | undefined;
  minPositionUsd: number;
  maxPositionUsd: number;
}) {
  return (input.lane === "V5" || input.lane === "V8") && typeof input.suggestedPositionUsd === "number"
    ? Math.max(input.minPositionUsd, Math.min(
        input.maxPositionUsd,
        input.scoreSizedPosition,
        input.suggestedPositionUsd
      ))
    : input.scoreSizedPosition;
}
import { tokenEnrichmentService } from "../tokenEnrichmentService.js";
import { simulatePaperBuyFill } from "./paperFillSimulator.js";
import { paperAccountService } from "./paperAccountService.js";
import { paperRiskService } from "./paperRiskService.js";
import { paperSellPlanService } from "./paperSellPlanService.js";
import type { V7AdaptiveExitPlan } from "./v7AdaptiveExitPlanService.js";
import { paperTradeEventService } from "./paperTradeEventService.js";
import { formatPaperBuyFilled, resolvePaperNotificationStrategyLabel, type PaperBuyNotificationInput } from "./paperTradeNotificationService.js";
import { assertPaperTradingOnly } from "./paperTradingGuard.js";
import { strategyConfigVersionService } from "../learning/strategyConfigVersionService.js";
import { tradeFeatureSnapshotService } from "../learning/tradeFeatureSnapshotService.js";
import { calculatePaperPositionUsd } from "../buyStrategy/positionSizingService.js";
import { positionMarketTimelineRepository } from "../../db/repositories/positionMarketTimelineRepository.js";
import { strategyRuntimeConfigService } from "../learning/strategyRuntimeConfigService.js";
import { createSellPlanFromPersistedExecutionPlan } from "../buyStrategy/buySellPlanService.js";
import { env } from "../../config/env.js";

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? value as Record<string, unknown> : {};
}

function validateCleanV3Context(signal: Awaited<ReturnType<typeof buySignalRepository.find>>) {
  const context = object(signal?.decisionContextJson);
  const intelligence = object(context.marketIntelligence);
  const risk = object(context.risk);
  const decision = object(context.decision);
  const pair = object(context.pair);
  const missing: string[] = [];
  if (!Object.keys(context).length) missing.push("decision_context");
  if (!Object.keys(decision).length) missing.push("decision");
  if (!Object.keys(pair).length) missing.push("pair_snapshot");
  if (Number(intelligence.sampleCount ?? 0) < 4) missing.push("four_market_snapshots");
  if (!intelligence.regime || intelligence.regime === "UNKNOWN") missing.push("token_regime");
  if (!intelligence.solRegime || intelligence.solRegime === "UNKNOWN") missing.push("sol_regime");
  if (!intelligence.memeMarketRegime || intelligence.memeMarketRegime === "UNKNOWN") missing.push("meme_market_regime");
  if (!Object.keys(risk).length) missing.push("risk_context");
  return { complete: missing.length === 0, missing };
}

export const paperBuyExecutionService = {
  async processBuySignal(buySignalId: string, options: {
    lane?: "V3" | "V5" | "V8";
    strategyConfigVersion?: Awaited<ReturnType<typeof strategyConfigVersionService.active>>;
    configOverrides?: Partial<Awaited<ReturnType<typeof strategyRuntimeConfigService.resolve>>["paperTrading"]>;
    exitPlan?: V7AdaptiveExitPlan;
  } = {}) {
    const startedAt = Date.now();
    const runtime = await strategyRuntimeConfigService.resolve();
    const config = { ...runtime.paperTrading, ...(options.configOverrides ?? {}) };
    assertPaperTradingOnly();

    const signal = await buySignalRepository.find(buySignalId);
    if (!signal) throw new Error("Buy signal not found.");
    const strategyConfigVersion = options.strategyConfigVersion ?? await strategyConfigVersionService.active();
    const lane = options.lane ?? "V3";
    logger.info("[PAPER_BUY_SIGNAL_RECEIVED]", { buySignalId, recommendation: signal.recommendation, tokenAddress: signal.tokenAddress });

    // Defense in depth: V3 can no longer execute even if an old queued signal,
    // manual endpoint, or future code path reaches the shared execution service.
    // Challenger lanes pass an explicit V5/V8 lane and remain unaffected.
    if (lane === "V3" && !env.enableV3PaperEntries) {
      await buySignalRepository.updatePaperTradeStatus({
        id: signal.id,
        status: "PAPER_STRATEGY_RETIRED"
      });
      return {
        status: "skipped",
        reason: "V3 is retired as a historical control; new V3 paper entries are disabled.",
        signal
      };
    }

    if (signal.paperTradeStatus === "PAPER_BOUGHT") {
      return { status: "skipped", reason: "Buy signal already paper bought.", signal };
    }
    const signalAgeMs = Date.now() - new Date(signal.createdAt).getTime();
    if (signalAgeMs > 3 * 60_000) {
      await buySignalRepository.updatePaperTradeStatus({ id: signal.id, status: "PAPER_EXPIRED" });
      return { status: "expired", reason: "Buy signal is older than 3 minutes and must be reevaluated from fresh market data.", signal };
    }
    if (config.requireSmartWalletConfirmation && signal.smartWalletConfirmationLevel === "none") {
      return { status: "skipped", reason: "Paper buy requires confirmation from a qualified tracked wallet.", signal };
    }
    const meetsPaperScore = signal.recommendation !== "REJECTED_RISK" && signal.buyScore >= config.minBuyScore;
    if (signal.recommendation !== "BUY_NOW" && !(config.buyStrongWatchEnabled && signal.recommendation === "STRONG_WATCH") && !meetsPaperScore) {
      return { status: "skipped", reason: `Paper buys require a non-rejected score of at least ${config.minBuyScore}.`, signal };
    }
    const releaseKey = String(strategyConfigVersion.configJson.releaseKey ?? "");
    if (releaseKey === "clean-telemetry-cohort-v3-2026-07-27") {
      const telemetry = validateCleanV3Context(signal);
      if (!telemetry.complete) {
        const reason = `INCOMPLETE_DATA: ${telemetry.missing.join(", ")}`;
        await Promise.all([
          buySignalRepository.updatePaperTradeStatus({ id: signal.id, status: "PAPER_REJECTED" }),
          paperTradeEventService.create({
            eventType: "PAPER_BUY_REJECTED_INCOMPLETE_DATA",
            title: "Paper buy rejected: incomplete data",
            message: reason,
            metadataJson: {
              buySignalId: signal.id,
              tokenAddress: signal.tokenAddress,
              strategyConfigVersionId: strategyConfigVersion.id,
              missing: telemetry.missing
            }
          })
        ]);
        return { status: "rejected", reason, telemetry };
      }
    }

    await buySignalRepository.updatePaperTradeStatus({ id: signal.id, status: "PAPER_EXECUTION_IN_PROGRESS" });
    const account = lane === "V5"
      ? await paperAccountService.getOrCreateV5Account()
      : lane === "V8"
        ? await paperAccountService.getOrCreateV8Account()
        : await paperAccountService.getOrCreateDefaultAccount();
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

    const scoreSizedPosition = calculatePaperPositionUsd({
      buyScore: signal.buyScore,
      riskLevel: signal.riskLevel,
      liquidityUsd: pair.liquidityUsd,
      smartWalletConfirmationLevel: signal.smartWalletConfirmationLevel,
      minPositionUsd: config.minPositionUsd,
      basePositionUsd: config.basePositionUsd,
      maxPositionUsd: config.maxPositionUsd
    });
    // V5 performs its own liquidity/cost-aware sizing during entry evaluation.
    // Do not silently enlarge that recommendation again from the diagnostic score.
    const requestedSize = resolveLanePositionSize({
      lane,
      scoreSizedPosition,
      suggestedPositionUsd: signal.suggestedPositionUsd,
      minPositionUsd: config.minPositionUsd,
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
    const fill = simulatePaperBuyFill(pair, requestedSize, config, { seed: order.id });
    if (fill.status === "FAILED" || fill.status === "REJECTED_STALE" || fill.tokenAmount <= 0) {
      await Promise.all([
        paperOrderRepository.markRejected(order.id, fill.failureReason ?? "Simulated paper execution failed.", {
          fillRatio: fill.fillRatio,
          quoteAgeMs: fill.quoteAgeMs,
          priceImpactBps: fill.priceImpactBps,
          networkFeeUsd: fill.networkFeeUsd,
          routingFeeUsd: fill.routingFeeUsd,
          details: fill
        }),
        buySignalRepository.updatePaperTradeStatus({ id: signal.id, status: "PAPER_REJECTED" }),
        paperTradeEventService.create({
          paperOrderId: order.id,
          eventType: fill.status === "REJECTED_STALE" ? "PAPER_BUY_STALE_QUOTE" : "PAPER_BUY_FILL_FAILED",
          title: "Paper buy not filled",
          message: fill.failureReason ?? "The simulated route could not fill under current market conditions.",
          priceUsd: pair.priceUsd,
          metadataJson: { execution: fill }
        })
      ]);
      return { status: "rejected", reason: fill.failureReason, order, fill };
    }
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
      volume1h: pair.volume1h,
      strategyLane: lane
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
        filledTokenAmount: fill.tokenAmount,
        status: fill.status === "PARTIAL" ? "PARTIALLY_FILLED" : "FILLED",
        fillRatio: fill.fillRatio,
        quoteAgeMs: fill.quoteAgeMs,
        priceImpactBps: fill.priceImpactBps,
        networkFeeUsd: fill.networkFeeUsd,
        routingFeeUsd: fill.routingFeeUsd,
        executionDetailsJson: fill
      }),
      paperSellPlanService.create(position.id, config, strategyConfigVersion, options.exitPlan)
    ]);
    if (!sellPlan) throw new Error("Executable paper sell plan was not created.");
    const executedSellPlan = createSellPlanFromPersistedExecutionPlan(sellPlan);
    await buySignalRepository.synchronizeExecutedSellPlan(signal.id, executedSellPlan);

    const buyNotification: PaperBuyNotificationInput = {
      strategyLane: lane,
      strategyVersionLabel: resolvePaperNotificationStrategyLabel({
        strategyLane: lane,
        releaseKey: String(strategyConfigVersion.configJson.releaseKey ?? "")
      }),
      exitTemplateName: sellPlan.exitTemplateName,
      tokenSymbol: pair.tokenSymbol, tokenName: pair.tokenName, tokenAddress: pair.tokenAddress,
      dexScreenerUrl: pair.dexScreenerUrl, sizeUsd: fill.notionalUsd, fillPriceUsd: fill.fillPriceUsd,
      tokenAmount: fill.tokenAmount, recommendation: signal.recommendation, buyScore: signal.buyScore,
      setupType: signal.setupType, marketCap: pair.marketCap ?? pair.fdv, liquidityUsd: pair.liquidityUsd,
      volume1h: pair.volume1h, stopLossPercent: sellPlan.stopLossPercent,
      tp1Multiple: sellPlan.takeProfit1Multiple, tp1SellPercent: sellPlan.takeProfit1SellPercent,
      tp2Multiple: sellPlan.takeProfit2Multiple, tp2SellPercent: sellPlan.takeProfit2SellPercent,
      tp3Multiple: sellPlan.takeProfit3Multiple, tp3SellPercent: sellPlan.takeProfit3SellPercent,
      moonbagPercent: sellPlan.moonbagPercent
    };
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
      marketSnapshotJson: pair.rawPayload,
      priceImpactBps: fill.priceImpactBps,
      networkFeeUsd: fill.networkFeeUsd,
      routingFeeUsd: fill.routingFeeUsd,
      fillRatio: fill.fillRatio,
      executionDetailsJson: fill,
      notificationOutbox: config.telegramEnabled ? {
        eventType: "PAPER_BUY_FILLED",
        dedupeKey: `paper-fill:${order.id}:buy`,
        message: formatPaperBuyFilled(buyNotification),
        payloadJson: {
          tokenAddress: pair.tokenAddress,
          side: "BUY",
          strategy: buyNotification.strategyVersionLabel ?? lane
        },
        paperOrderId: order.id,
        paperPositionId: position.id
      } : undefined
    });

    await tradeFeatureSnapshotService.recordEntrySnapshot({
      paperPositionId: position.id,
      buySignalId: signal.id,
      tokenAddress: pair.tokenAddress,
      pairAddress: pair.pairAddress,
      pair,
      strategyConfigVersionId: strategyConfigVersion.id
    });
    await positionMarketTimelineRepository.append({
      paperPositionId: position.id,
      tokenAddress: pair.tokenAddress,
      pairAddress: pair.pairAddress,
      observedAt: new Date(),
      eventType: "ENTRY_FILL",
      marketSnapshot: {
        pair,
        execution: fill,
        sellPlan: executedSellPlan,
        orderId: order.id,
        fillId: filledOrder?.id ?? null
      },
      intelligence: (signal.decisionContextJson?.marketIntelligence as Record<string, unknown> | undefined) ?? {},
      participantContext: {
        actualUniqueParticipants5m:
          (signal.decisionContextJson?.marketIntelligence as Record<string, unknown> | undefined)
            ?.actualUniqueParticipants5m ?? null
      },
      source: "paper_entry_fill"
    });

    await Promise.all([
      buySignalRepository.updatePaperTradeStatus({ id: signal.id, status: "PAPER_BOUGHT", paperPositionId: position.id }),
      paperTradeEventService.create({
        paperPositionId: position.id,
        paperOrderId: order.id,
        eventType: "PAPER_BUY_FILLED",
        title: "Paper buy filled",
        message: fill.status === "PARTIAL"
          ? `Simulated paper buy partially filled (${Math.round(fill.fillRatio * 100)}%) under live market conditions.`
          : "Simulated paper buy filled from live DEX Screener market data. No real funds used.",
        priceUsd: fill.fillPriceUsd,
        tokenAmount: fill.tokenAmount,
        positionSizeUsd: fill.notionalUsd,
        metadataJson: { buySignalId: signal.id, execution: fill, sellPlan: executedSellPlan, paperLane: lane }
      })
    ]);

    await paperAccountRepository.recalculate(account.id);
    logger.info("[PAPER_BUY_FILLED]", { buySignalId, positionId: position.id, paperLane: lane, latencyMs: Date.now() - startedAt });
    logger.info("[PAPER_POSITION_OPENED]", { positionId: position.id, tokenAddress: pair.tokenAddress });
    return { status: "filled", order: filledOrder, position, fill };
  }
};
