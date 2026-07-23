import { getBuyStrategyConfig, updateBuyStrategyRuntimeConfig, type BuyStrategyConfig } from "../../config/buyStrategyConfig.js";
import { buySignalReasonRepository } from "../../db/repositories/buySignalReasonRepository.js";
import { buySignalRepository } from "../../db/repositories/buySignalRepository.js";
import { buyStrategyRunRepository } from "../../db/repositories/buyStrategyRunRepository.js";
import { tokenRepository } from "../../db/repositories/tokenRepository.js";
import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";
import { telegramClient } from "../../integrations/telegram/telegramClient.js";
import { logger } from "../../utils/logger.js";
import { tokenEnrichmentService } from "../tokenEnrichmentService.js";
import { paperTradingService } from "../paperTrading/paperTradingService.js";
import { getPaperTradingConfig } from "../../config/paperTradingConfig.js";
import { evaluateHardGates } from "./buySignalGateService.js";
import { recommendationForScore, scoreBuySignal } from "./buySignalScoringService.js";
import { createInitialSellPlan } from "./buySellPlanService.js";
import { buyRiskService } from "./buyRiskService.js";
import { classifyBuySetup } from "./buySetupClassifier.js";
import { getBuyPressure, getMarketCap, getPairAgeMinutes } from "./marketSnapshotService.js";
import { calculateSuggestedPositionUsd } from "./positionSizingService.js";
import { smartWalletConfirmationService } from "./smartWalletConfirmationService.js";
import type { BuySignalEvaluation, BuySignalReason } from "./types.js";

function riskLevel(pair: NormalizedDexPair): BuySignalEvaluation["riskLevel"] {
  const marketCap = getMarketCap(pair) ?? 0;
  if ((pair.liquidityUsd ?? 0) < 15_000 || marketCap < 75_000) return "extreme";
  if ((pair.liquidityUsd ?? 0) < 50_000 || marketCap < 250_000) return "high";
  return "medium";
}

function buildPositiveReasons(evaluation: Omit<BuySignalEvaluation, "reasons" | "rejectionReason" | "status">): BuySignalReason[] {
  const pressure = getBuyPressure(evaluation.pair);
  const reasons: BuySignalReason[] = [
    { reasonType: "risk_warning", severity: "warning", message: "High-risk meme coin. Personal signal only. Not financial advice." }
  ];
  if ((evaluation.pair.liquidityUsd ?? 0) >= 10_000) reasons.push({ reasonType: "liquidity_passed", severity: "info", message: "Liquidity passed the configured minimum." });
  if (evaluation.pair.volume5m >= 1_000 || evaluation.pair.volume1h >= 5_000) reasons.push({ reasonType: "volume_active", severity: "info", message: "Recent volume is active enough for review." });
  if (pressure.buySellRatio5m >= 1.15) reasons.push({ reasonType: "buy_pressure", severity: "info", message: "5m buy pressure is stronger than sell pressure." });
  if (evaluation.smartWallet.confirmationLevel !== "none") reasons.push({ reasonType: "smart_wallet_confirmation", severity: "info", message: `Top smart-wallet confirmation is ${evaluation.smartWallet.confirmationLevel}.` });
  if (evaluation.smartWallet.solanaTrackerKnownWalletOverlap > 0) {
    reasons.push({
      reasonType: "solanatracker_known_wallet_overlap",
      severity: "info",
      message: `${evaluation.smartWallet.solanaTrackerKnownWalletOverlap} qualified tracked wallet${evaluation.smartWallet.solanaTrackerKnownWalletOverlap === 1 ? "" : "s"} appeared in SolanaTracker trader data for this token.`
    });
  }
  if (evaluation.smartWallet.solanaTrackerCandidateCount > 0 && evaluation.smartWallet.solanaTrackerKnownWalletOverlap === 0) {
    reasons.push({
      reasonType: "solanatracker_unproven_trader_context",
      severity: "warning",
      message: `SolanaTracker found ${evaluation.smartWallet.solanaTrackerCandidateCount} trader candidates, but none are qualified tracked wallets yet.`
    });
  }
  if (evaluation.risk.solanaTrackerTopHolderPercent !== null && evaluation.risk.solanaTrackerTopHolderPercent >= 20) {
    reasons.push({
      reasonType: "holder_concentration_warning",
      severity: "warning",
      message: `SolanaTracker top-holder concentration is ${evaluation.risk.solanaTrackerTopHolderPercent}%.`
    });
  }
  if (evaluation.risk.solanaTrackerRiskReasons.length > 0) {
    reasons.push({
      reasonType: "solanatracker_risk_context",
      severity: "warning",
      message: `SolanaTracker risk context: ${evaluation.risk.solanaTrackerRiskReasons.slice(0, 3).join("; ")}.`
    });
  }
  if (evaluation.setupType !== "NONE") reasons.push({ reasonType: "setup_type", severity: "info", message: `Setup classified as ${evaluation.setupType.replaceAll("_", " ")}.` });
  return reasons;
}

function formatTelegramBuySignal(signal: BuySignalEvaluation) {
  const marketCap = getMarketCap(signal.pair);
  const text = [
    "🟢 Meme Coin Buy Signal",
    "",
    `Token: $${signal.pair.tokenSymbol} - ${signal.pair.tokenName}`,
    `Setup: ${signal.setupType.replaceAll("_", " ")}`,
    `Recommendation: ${signal.recommendation}`,
    `Score: ${signal.buyScore}/100`,
    `Suggested Size: $${signal.suggestedPositionUsd ?? 0} max`,
    "",
    `Price: ${signal.pair.priceUsd ?? "N/A"}`,
    `Market Cap: ${marketCap ?? "N/A"}`,
    `Liquidity: ${signal.pair.liquidityUsd ?? "N/A"}`,
    `Volume 5m: ${signal.pair.volume5m}`,
    `Volume 1h: ${signal.pair.volume1h}`,
    `Pair Age: ${signal.pairAgeMinutes ?? "N/A"} minutes`,
    "",
    `Top-20 buys 30m: ${signal.smartWallet.buys30m}`,
    `Top-20 sells 30m: ${signal.smartWallet.sells30m}`,
    `Avg wallet score: ${signal.smartWallet.averageWalletScore ?? "N/A"}`,
    `SolanaTracker known wallet overlap: ${signal.smartWallet.solanaTrackerKnownWalletOverlap}`,
    "",
    `Plan: Stop ${signal.sellPlan.plannedStopLossPercent}%, TP1 ${signal.sellPlan.plannedTakeProfit1Percent}%, TP2 ${signal.sellPlan.plannedTakeProfit2Percent}%, TP3 ${signal.sellPlan.plannedTakeProfit3Percent}%`,
    "",
    signal.pair.dexScreenerUrl ?? "",
    "",
    `Contract: ${signal.pair.tokenAddress}`,
    "",
    "Personal signal only. Not financial advice. No auto-buy was executed."
  ].join("\n");
  return text.replace(/[_*[\]()~`>#+\-=|{}.!]/g, "\\$&");
}

async function maybeSendTelegram(signal: BuySignalEvaluation, config: BuyStrategyConfig) {
  if (!config.telegramEnabled) return;
  if (signal.recommendation !== "BUY_NOW" && signal.recommendation !== "STRONG_WATCH") return;
  const result = await telegramClient.sendMessage(formatTelegramBuySignal(signal));
  logger.info(result.ok ? "[BUY_SIGNAL_TELEGRAM_SENT]" : "[BUY_SIGNAL_TELEGRAM_FAILED]", {
    tokenAddress: signal.pair.tokenAddress,
    recommendation: signal.recommendation,
    error: result.errorMessage
  });
}

export const buyStrategyService = {
  async evaluatePair(pair: NormalizedDexPair, options: { persist?: boolean } = {}): Promise<BuySignalEvaluation & { storedSignal?: unknown; paperTrade?: unknown }> {
    const config = getBuyStrategyConfig();
    const [smartWallet, risk] = await Promise.all([
      smartWalletConfirmationService.getForToken(pair.tokenAddress, config),
      buyRiskService.getRiskState(pair, config)
    ]);

    const hardGates = evaluateHardGates({ pair, config, smartWallet, risk });
    const setupType = classifyBuySetup(pair, smartWallet, config);
    const scoreBreakdown = scoreBuySignal(pair, smartWallet, config);
    const recommendation = recommendationForScore(scoreBreakdown.buyScore, !hardGates.passed);
    const rl = riskLevel(pair);
    const suggestedPositionUsd = calculateSuggestedPositionUsd({
      recommendation,
      buyScore: scoreBreakdown.buyScore,
      riskLevel: rl,
      liquidityUsd: pair.liquidityUsd,
      smartWallet,
      config
    });

    const baseEvaluation = {
      pair,
      setupType,
      recommendation,
      buyScore: scoreBreakdown.buyScore,
      riskLevel: rl,
      suggestedPositionUsd,
      smartWallet,
      risk,
      scoreBreakdown,
      sellPlan: createInitialSellPlan(config),
      pairAgeMinutes: getPairAgeMinutes(pair),
      signalType: "BUY_SIGNAL" as const
    };

    const evaluation: BuySignalEvaluation = {
      ...baseEvaluation,
      status: hardGates.passed ? "preview" : "rejected",
      rejectionReason: hardGates.passed ? null : hardGates.reasons[0]?.message ?? "Rejected by risk gates.",
      reasons: hardGates.passed ? buildPositiveReasons(baseEvaluation) : hardGates.reasons
    };

    logger.info(
      evaluation.recommendation === "REJECTED_RISK" ? "[BUY_SIGNAL_REJECTED_RISK]" :
        evaluation.recommendation === "BUY_NOW" ? "[BUY_SIGNAL_BUY_NOW]" :
          evaluation.recommendation === "STRONG_WATCH" ? "[BUY_SIGNAL_STRONG_WATCH]" :
            "[BUY_SIGNAL_EVALUATED]",
      {
        token: pair.tokenSymbol,
        tokenAddress: pair.tokenAddress,
        recommendation: evaluation.recommendation,
        score: evaluation.buyScore,
        setupType: evaluation.setupType,
        rejectionReason: evaluation.rejectionReason
      }
    );

    if (!options.persist) return evaluation;

    const storedSignal = await buySignalRepository.create({ ...evaluation, status: evaluation.status === "rejected" ? "rejected" : "stored" });
    await buySignalReasonRepository.createMany(storedSignal.id, evaluation.reasons);
    await maybeSendTelegram(evaluation, config);

    let paperTrade: unknown;
    const paperConfig = getPaperTradingConfig();
    const hasSmartWalletConfirmation = evaluation.smartWallet.confirmationLevel !== "none";
    const paperEligible = hardGates.passed &&
      evaluation.buyScore >= paperConfig.minBuyScore &&
      (!paperConfig.requireSmartWalletConfirmation || hasSmartWalletConfirmation);
    if (config.paperBuyEnabled && storedSignal.priceUsd && (evaluation.recommendation === "BUY_NOW" || paperEligible)) {
      paperTrade = await paperTradingService.processBuySignal(storedSignal.id).catch((error) => ({
        status: "error",
        error: error instanceof Error ? error.message : "Paper buy failed."
      }));
      logger.info("[BUY_SIGNAL_PAPER_TRADE_CREATED]", { buySignalId: storedSignal.id, tokenAddress: storedSignal.tokenAddress });
    }

    return { ...evaluation, storedSignal, paperTrade };
  },

  async evaluateToken(input: { chainId?: string; tokenAddress: string; pairAddress?: string; persist?: boolean }) {
    const pair = await tokenEnrichmentService.enrichToken(input.chainId ?? "solana", input.tokenAddress);
    if (!pair) {
      throw new Error("No valid DEX Screener pair data found for token.");
    }
    if (input.pairAddress && pair.pairAddress.toLowerCase() !== input.pairAddress.toLowerCase()) {
      logger.warn("[BUY_SIGNAL_PAIR_MISMATCH]", { requestedPair: input.pairAddress, selectedPair: pair.pairAddress });
    }
    return this.evaluatePair(pair, { persist: input.persist });
  },

  async runCurrentCandidates() {
    const run = await buyStrategyRunRepository.create();
    logger.info("[BUY_STRATEGY_RUN_STARTED]", { runId: run.id });
    let errorCount = 0;
    const signals = [];
    const tokens = await tokenRepository.latest(30);

    for (const token of tokens) {
      const tokenAddress = token.tokenAddress;
      try {
        const result = await this.evaluateToken({ chainId: token.chainId, tokenAddress, persist: true });
        signals.push(result);
      } catch (error) {
        errorCount += 1;
        logger.warn("[BUY_SIGNAL_REJECTED]", {
          tokenAddress,
          error: error instanceof Error ? error.message : "Unknown buy signal error"
        });
      }
    }

    const averageScore = signals.length
      ? signals.reduce((sum, item) => sum + item.buyScore, 0) / signals.length
      : null;
    const finished = await buyStrategyRunRepository.finish(run.id, {
      evaluatedTokens: signals.length,
      buyNowCount: signals.filter((item) => item.recommendation === "BUY_NOW").length,
      strongWatchCount: signals.filter((item) => item.recommendation === "STRONG_WATCH").length,
      watchCount: signals.filter((item) => item.recommendation === "WATCH").length,
      rejectedCount: signals.filter((item) => item.recommendation === "REJECTED_RISK").length,
      errorCount,
      averageScore
    });
    logger.info("[BUY_STRATEGY_RUN_FINISHED]", finished ?? { runId: run.id });
    return { run: finished, signals };
  },

  async list(filters: Parameters<typeof buySignalRepository.list>[0]) {
    return buySignalRepository.list(filters);
  },

  async detail(id: string) {
    const signal = await buySignalRepository.find(id);
    if (!signal) return null;
    const reasons = await buySignalReasonRepository.listForSignal(id);
    return { signal, reasons };
  },

  async status() {
    const config = getBuyStrategyConfig();
    const lastRun = await buyStrategyRunRepository.latest();
    return {
      enabled: config.enabled,
      realAutoBuyEnabled: config.realAutoBuyEnabled,
      paperBuyEnabled: config.paperBuyEnabled,
      lastRunTime: lastRun?.finishedAt ?? lastRun?.startedAt ?? null,
      evaluatedTokenCount: lastRun?.evaluatedTokens ?? 0,
      buyNowCount: lastRun?.buyNowCount ?? 0,
      strongWatchCount: lastRun?.strongWatchCount ?? 0,
      rejectedCount: lastRun?.rejectedCount ?? 0,
      currentConfig: config,
      activeRiskLimits: {
        maxOpenPositions: config.maxOpenPositions,
        maxBuysPerDay: config.maxBuysPerDay,
        maxDailyLossUsd: config.maxDailyLossUsd,
        maxPortfolioMemeExposureUsd: config.maxPortfolioMemeExposureUsd,
        maxPositionUsd: config.maxPositionUsd
      }
    };
  },

  updateConfig(input: Partial<BuyStrategyConfig>) {
    return updateBuyStrategyRuntimeConfig(input);
  }
};
