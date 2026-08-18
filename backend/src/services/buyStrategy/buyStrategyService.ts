import { getBuyStrategyConfig, updateBuyStrategyRuntimeConfig, type BuyStrategyConfig } from "../../config/buyStrategyConfig.js";
import { buySignalReasonRepository } from "../../db/repositories/buySignalReasonRepository.js";
import { buySignalRepository } from "../../db/repositories/buySignalRepository.js";
import { buyStrategyRunRepository } from "../../db/repositories/buyStrategyRunRepository.js";
import { tokenRepository } from "../../db/repositories/tokenRepository.js";
import { pairRepository } from "../../db/repositories/pairRepository.js";
import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";
import { telegramClient } from "../../integrations/telegram/telegramClient.js";
import { logger } from "../../utils/logger.js";
import { tokenEnrichmentService } from "../tokenEnrichmentService.js";
import { paperTradingService } from "../paperTrading/paperTradingService.js";
import { evaluateHardGates } from "./buySignalGateService.js";
import { recommendationForScore, scoreBuySignal } from "./buySignalScoringService.js";
import { createInitialSellPlan } from "./buySellPlanService.js";
import { buyRiskService } from "./buyRiskService.js";
import { classifyBuySetup } from "./buySetupClassifier.js";
import { getBuyPressure, getMarketCap, getPairAgeMinutes } from "./marketSnapshotService.js";
import { calculateSuggestedPositionUsd } from "./positionSizingService.js";
import { smartWalletConfirmationService } from "./smartWalletConfirmationService.js";
import { narrativeConfirmationService } from "./narrativeConfirmationService.js";
import type { BuySignalEvaluation, BuySignalReason } from "./types.js";
import { observeDownturnRecovery } from "./downturnRecoveryService.js";
import { hydrateMarketIntelligenceHistory, observeMarketIntelligence } from "./marketIntelligenceService.js";
import { getGlobalMarketContext } from "./globalMarketRegimeService.js";
import { candidateSnapshotService } from "./candidateSnapshotService.js";
import { entryStrategyChallengerService } from "../learning/entryStrategyChallengerService.js";
import { v5StrategyChallengerService } from "../learning/v5StrategyChallengerService.js";
import { v8LowCapChallengerService } from "../learning/v8LowCapChallengerService.js";
import { candidateMarketSnapshotRepository } from "../../db/repositories/candidateMarketSnapshotRepository.js";
import { passesFreeOnChainPreflight } from "./onChainEntryPreflight.js";
import { strategyRuntimeConfigService } from "../learning/strategyRuntimeConfigService.js";
import { env } from "../../config/env.js";
import { candidateDiscoveryHealthService } from "../candidateDiscoveryHealthService.js";
import { prisma } from "../../db/client.js";

let participantValidationCache: {
  expiresAt: number;
  approved: boolean;
} | null = null;

async function participantInfluenceApproved() {
  if (env.onChainIntelligenceRecordOnly) return false;
  if (participantValidationCache && participantValidationCache.expiresAt > Date.now()) {
    return participantValidationCache.approved;
  }
  const rows = await prisma.$queryRaw<Array<{ sampleSize: number; matches: number }>>`
    SELECT COUNT(*) FILTER (WHERE is_match IS NOT NULL)::int AS "sampleSize",
      COUNT(*) FILTER (WHERE is_match = true)::int AS matches
    FROM helius_signal_validations
    WHERE upper(signal_type) SIMILAR TO '%(PARTICIPANT|BUYER|SELLER)%'
  `;
  const sampleSize = rows[0]?.sampleSize ?? 0;
  const accuracyPercent = sampleSize ? (rows[0]?.matches ?? 0) / sampleSize * 100 : 0;
  const approved = sampleSize >= 50 && accuracyPercent >= 90;
  participantValidationCache = { expiresAt: Date.now() + 5 * 60_000, approved };
  return approved;
}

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
  if (evaluation.risk.creatorRisk !== "UNKNOWN") {
    reasons.push({
      reasonType: "creator_wallet_risk",
      severity: evaluation.risk.creatorRisk === "HIGH" ? "critical" : evaluation.risk.creatorRisk === "ELEVATED" ? "warning" : "info",
      message: `Creator/deployer wallet risk is ${evaluation.risk.creatorRisk.toLowerCase()}${evaluation.risk.creatorHoldingPercent !== null ? ` at ${evaluation.risk.creatorHoldingPercent}% ownership` : ""}.`
    });
  }
  if (evaluation.risk.connectedWalletRisk !== "UNKNOWN") {
    reasons.push({
      reasonType: "connected_wallet_risk",
      severity: evaluation.risk.connectedWalletRisk === "HIGH" ? "critical" : evaluation.risk.connectedWalletRisk === "ELEVATED" ? "warning" : "info",
      message: `Verified shared-funder cluster risk is ${evaluation.risk.connectedWalletRisk.toLowerCase()}; token-account ownership alone is not treated as coordination.`
    });
  }
  if (evaluation.setupType !== "NONE") reasons.push({ reasonType: "setup_type", severity: "info", message: `Setup classified as ${evaluation.setupType.replaceAll("_", " ")}.` });
  reasons.push({
    reasonType: "market_regime",
    severity: evaluation.marketIntelligence.regime === "WEAKENING" ? "warning" : "info",
    message: `Rolling market regime: ${evaluation.marketIntelligence.regime.replaceAll("_", " ")} from ${evaluation.marketIntelligence.sampleCount} observation(s).`
  });
  reasons.push({
    reasonType: "entry_confidence",
    severity: evaluation.marketIntelligence.confidencePercent >= 60 ? "info" : "warning",
    message: `Contextual entry confidence is ${evaluation.marketIntelligence.confidencePercent}% with ${evaluation.marketIntelligence.flowQuality} order-flow quality and ${evaluation.marketIntelligence.marketBreadth.replaceAll("_", " ")} candidate breadth.`
  });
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
  async evaluatePair(pair: NormalizedDexPair, options: { persist?: boolean } = {}): Promise<BuySignalEvaluation & { storedSignal?: unknown; paperTrade?: unknown; deduplicated?: boolean }> {
    const runtime = await strategyRuntimeConfigService.resolve();
    const config = runtime.buyStrategy;
    const paperConfig = runtime.paperTrading;
    const [persistedHistory, globalMarket, participantInfluenceAllowed] = await Promise.all([
      candidateMarketSnapshotRepository.history(pair.tokenAddress).catch(() => []),
      getGlobalMarketContext(),
      participantInfluenceApproved().catch(() => false)
    ]);
    hydrateMarketIntelligenceHistory(pair.tokenAddress, persistedHistory);
    const rollingIntelligence = observeMarketIntelligence(pair, Date.now(), globalMarket);
    const allowPaidOnChain = passesFreeOnChainPreflight(pair, config, rollingIntelligence);
    const [smartWallet, narrative, risk] = await Promise.all([
      smartWalletConfirmationService.getForToken(pair.tokenAddress, config),
      narrativeConfirmationService.getForToken(pair.tokenAddress),
      buyRiskService.getRiskState(pair, config, allowPaidOnChain)
    ]);

    const downturnRecovery = observeDownturnRecovery({
      tokenAddress: pair.tokenAddress,
      priceUsd: pair.priceUsd
    });
    const candidateAnalysis = await candidateSnapshotService.analyze(
      pair,
      rollingIntelligence,
      risk,
      allowPaidOnChain
    );
    const marketIntelligence = {
      ...rollingIntelligence,
      ...candidateAnalysis,
      actualUniqueParticipants5m: participantInfluenceAllowed
        ? candidateAnalysis.actualUniqueParticipants5m : null
    };
    const hardGates = evaluateHardGates({ pair, config, smartWallet, narrative, risk, downturnRecovery, intelligence: marketIntelligence });
    const setupType = classifyBuySetup(pair, smartWallet, config, marketIntelligence);
    const setupReasons: BuySignalReason[] = setupType === "NONE"
      ? [{
          reasonType: "no_recognized_entry_setup",
          severity: "critical",
          message: marketIntelligence.sampleCount < 2
            ? "No recognized current setup; rolling market intelligence is still warming up for this token."
            : "The token meets basic settings but does not currently show a breakout, healthy recovery, pullback re-entry, or qualified-wallet setup."
        }]
      : [];
    const decisionReasons = [...hardGates.reasons, ...setupReasons];
    const decisionPassed = hardGates.passed && setupReasons.length === 0;
    const scoreBreakdown = scoreBuySignal(pair, smartWallet, config, marketIntelligence, narrative);
    const recommendation = recommendationForScore(scoreBreakdown.buyScore, !decisionPassed);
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
      narrative,
      risk,
      scoreBreakdown,
      marketIntelligence,
      sellPlan: createInitialSellPlan(paperConfig),
      pairAgeMinutes: getPairAgeMinutes(pair),
      signalType: "BUY_SIGNAL" as const
      ,
      runtimeConfig: {
        strategyConfigVersionId: runtime.strategyConfigVersionId,
        strategyVersion: runtime.strategyVersion,
        strategyName: runtime.strategyName,
        strategySource: runtime.strategySource,
        strategyHash: runtime.strategyHash,
        learnedOverridesApplied: runtime.learnedOverridesApplied,
        buyStrategy: runtime.buyStrategy as unknown as Record<string, unknown>,
        paperTrading: runtime.paperTrading as unknown as Record<string, unknown>,
        hardSafetyLimits: runtime.hardSafetyLimits
      }
    };

    const evaluation: BuySignalEvaluation = {
      ...baseEvaluation,
      status: decisionPassed ? "preview" : "rejected",
      rejectionReason: decisionPassed ? null : decisionReasons.find((reason) => reason.severity === "critical")?.message ?? "Rejected by entry intelligence.",
      reasons: decisionPassed ? [...buildPositiveReasons(baseEvaluation), ...decisionReasons] : decisionReasons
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

    const marketCap = getMarketCap(pair) ?? 0;
    const liquidityVolumePassed = (pair.liquidityUsd ?? 0) >= config.minLiquidityUsd &&
      pair.volume5m >= config.minVolume5mUsd &&
      pair.volume5m >= (pair.liquidityUsd ?? 0) * config.minVolume5mLiquidityRatio;
    await candidateDiscoveryHealthService.recordEvaluation({
      tokenAddress: pair.tokenAddress,
      rejectionReason: evaluation.rejectionReason,
      passed: liquidityVolumePassed
    }).catch((error) => logger.warn("[CANDIDATE_DISCOVERY_HEALTH_FAILED]", {
      tokenAddress: pair.tokenAddress,
      error: error instanceof Error ? error.message : "Unknown discovery-health error"
    }));
    const warmupSnapshotWorthy = evaluation.pairAgeMinutes !== null && evaluation.pairAgeMinutes <= 6 * 60 &&
      marketCap >= config.minMarketCapUsd && marketCap <= config.maxBuyMarketCapUsd &&
      (pair.liquidityUsd ?? 0) >= config.minLiquidityUsd * 0.7 &&
      pair.volume5m >= config.minVolume5mUsd * 0.5 &&
      pair.buys5m + pair.sells5m >= Math.max(5, Math.floor(config.min5mTxns / 2));
    const v8MarketCap = pair.marketCap ?? pair.fdv ?? 0;
    // Build V8's four-observation confirmation while an active launch is
    // approaching the executable band. Waiting until $40k to begin recording
    // caused otherwise valid launches to pass through the band before they
    // could become four-snapshot ready.
    const v8WarmupSnapshotWorthy = evaluation.pairAgeMinutes !== null && evaluation.pairAgeMinutes <= 12 * 60 &&
      v8MarketCap >= 15_000 && v8MarketCap <= 100_000 &&
      (pair.liquidityUsd ?? 0) >= Math.max(5_000, v8MarketCap * 0.10) &&
      pair.volume5m >= Math.max(250, config.minVolume5mUsd * 0.25) &&
      pair.buys5m + pair.sells5m >= Math.max(5, Math.floor(config.min5mTxns / 2));
    const snapshotWorthy =
      (pair.liquidityUsd ?? 0) >= config.minLiquidityUsd &&
      marketCap >= config.minMarketCapUsd &&
      pair.volume5m >= Math.min(config.minVolume5mUsd, 1_000) &&
      pair.buys5m + pair.sells5m >= Math.min(config.min5mTxns, 10);
    if (snapshotWorthy || warmupSnapshotWorthy || v8WarmupSnapshotWorthy || risk.hasOpenPosition) {
      await candidateSnapshotService.persist(pair, marketIntelligence, risk, candidateAnalysis).catch((error) => {
        logger.warn("[CANDIDATE_SNAPSHOT_FAILED]", {
          tokenAddress: pair.tokenAddress,
          error: error instanceof Error ? error.message : "Unknown candidate snapshot error"
        });
      });
    }

    // V5 owns an isolated paper lane. It observes every sufficiently warmed candidate,
    // independent of whether the active V3 policy accepts or rejects the same token.
    if ((marketIntelligence.recentWindowSampleCount ?? 0) >= 4) {
      await v5StrategyChallengerService.evaluateIndependent(evaluation).catch((error) => {
        logger.warn("[V5_INDEPENDENT_PAPER_EVALUATION_FAILED]", {
          tokenAddress: pair.tokenAddress,
          error: error instanceof Error ? error.message : "Unable to evaluate independent V5 paper lane."
        });
      });
      await v8LowCapChallengerService.evaluateIndependent(evaluation).catch((error) => {
        logger.warn("[V8_INDEPENDENT_PAPER_EVALUATION_FAILED]", {
          tokenAddress: pair.tokenAddress,
          error: error instanceof Error ? error.message : "Unable to evaluate independent V8 paper lane."
        });
      });
    }

    const hasSmartWalletConfirmation = evaluation.smartWallet.confirmationLevel !== "none";
    const paperEligible = decisionPassed &&
      evaluation.buyScore >= paperConfig.minBuyScore &&
      evaluation.marketIntelligence.confidencePercent >= 55 &&
      (!paperConfig.requireSmartWalletConfirmation || hasSmartWalletConfirmation);

    if (evaluation.status === "rejected") {
      const nearQualified = evaluation.setupType !== "NONE" ||
        evaluation.buyScore >= Math.max(60, paperConfig.minBuyScore - 10) ||
        evaluation.smartWallet.confirmationLevel !== "none" ||
        evaluation.narrative.confirmed ||
        risk.hasOpenPosition;
      if (!nearQualified) {
        await buySignalRepository.recordRejectionSummary({
          rejectionReason: evaluation.rejectionReason ?? "Rejected by entry intelligence.",
          setupType: evaluation.setupType,
          recommendation: evaluation.recommendation,
          buyScore: evaluation.buyScore,
          tokenAddress: evaluation.pair.tokenAddress,
          pairAddress: evaluation.pair.pairAddress,
          context: {
            liquidityUsd: evaluation.pair.liquidityUsd,
            volume5m: evaluation.pair.volume5m,
            marketCap: getMarketCap(evaluation.pair),
            pairAgeMinutes: evaluation.pairAgeMinutes,
            sampleCount: evaluation.marketIntelligence.sampleCount
          }
        }).catch((error) => logger.warn("[BUY_REJECTION_SUMMARY_FAILED]", {
          error: error instanceof Error ? error.message : "Unknown rejection-summary error"
        }));
      }
      const duplicate = await buySignalRepository.findRecentEquivalentRejection({
        tokenAddress: evaluation.pair.tokenAddress,
        recommendation: evaluation.recommendation,
        setupType: evaluation.setupType,
        buyScore: evaluation.buyScore,
        rejectionReason: evaluation.rejectionReason,
        withinMinutes: nearQualified ? 15 : 360,
        scoreTolerance: nearQualified ? 0 : 100
      });
      if (duplicate) {
        logger.info("[BUY_SIGNAL_REJECTION_DEDUPED]", {
          tokenAddress: evaluation.pair.tokenAddress,
          existingSignalId: duplicate.id,
          recommendation: evaluation.recommendation
        });
        return { ...evaluation, storedSignal: duplicate, deduplicated: true };
      }
    }

    const paperTradeStatus = evaluation.status === "rejected"
      ? "PAPER_REJECTED"
      : paperEligible && !env.enableV3PaperEntries
        ? "PAPER_STRATEGY_RETIRED"
        : paperEligible
          ? "AWAITING_PAPER_EVALUATION"
          : "PAPER_NOT_ELIGIBLE";
    const storedSignal = await buySignalRepository.create(
      { ...evaluation, status: evaluation.status === "rejected" ? "rejected" : "stored" },
      { paperTradeStatus }
    );
    const normalizedReasons = evaluation.status === "rejected"
      ? evaluation.reasons.filter((reason) => reason.severity === "critical").slice(0, 3)
      : evaluation.reasons;
    await buySignalReasonRepository.createMany(storedSignal.id, normalizedReasons);
    await maybeSendTelegram(evaluation, config);

    let paperTrade: unknown;
    if (paperEligible) {
      await entryStrategyChallengerService.record({
        buySignalId: storedSignal.id,
        tokenAddress: storedSignal.tokenAddress,
        pairAddress: storedSignal.pairAddress,
        activeWouldBuy: true,
        activeScore: evaluation.buyScore,
        pair,
        intelligence: marketIntelligence,
        setupType,
        risk,
        requestedPositionUsd: evaluation.suggestedPositionUsd
      }).catch((error) => {
        logger.warn("[ENTRY_CHALLENGER_RECORD_FAILED]", {
          buySignalId: storedSignal.id,
          error: error instanceof Error ? error.message : "Unable to record v4 shadow decision."
        });
      });
      await v5StrategyChallengerService.record({
        buySignalId: storedSignal.id,
        tokenAddress: storedSignal.tokenAddress,
        pairAddress: storedSignal.pairAddress,
        activeWouldBuy: true,
        activeScore: evaluation.buyScore,
        pair,
        intelligence: marketIntelligence,
        setupType,
        risk,
        requestedPositionUsd: evaluation.suggestedPositionUsd
      }).catch((error) => {
        logger.warn("[V5_ENTRY_CHALLENGER_RECORD_FAILED]", {
          buySignalId: storedSignal.id,
          error: error instanceof Error ? error.message : "Unable to record V5 shadow decision."
        });
      });
    }
    if (config.paperBuyEnabled && env.enableV3PaperEntries && storedSignal.priceUsd && paperEligible) {
      paperTrade = await paperTradingService.processBuySignal(storedSignal.id).catch((error) => ({
        status: "error",
        error: error instanceof Error ? error.message : "Paper buy failed."
      }));
      logger.info("[BUY_SIGNAL_PAPER_TRADE_CREATED]", { buySignalId: storedSignal.id, tokenAddress: storedSignal.tokenAddress });
    } else if (paperEligible && !env.enableV3PaperEntries) {
      paperTrade = {
        status: "skipped",
        reason: "V3 is retired as a historical control; new V3 paper entries are disabled."
      };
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
    // Strategy evaluation already paid for this live quote. Persist it so the
    // candidate pool, dashboard, snapshots and every strategy see the same
    // current market rather than an old discovery-time pair.
    const token = await tokenRepository.upsertToken(pair);
    await pairRepository.upsertPair(pair, token.id);
    return this.evaluatePair(pair, { persist: input.persist });
  },

  async runCurrentCandidates() {
    const run = await buyStrategyRunRepository.create();
    logger.info("[BUY_STRATEGY_RUN_STARTED]", { runId: run.id });
    let errorCount = 0;
    const signals = [];
    const tokens = await tokenRepository.activeLatest(100);

    for (const token of tokens) {
      const tokenAddress = token.tokenAddress;
      try {
        const result = await this.evaluateToken({ chainId: token.chainId, tokenAddress, persist: true });
        signals.push(result);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown buy signal error";
        const temporarilyUnavailable = message === "No valid DEX Screener pair data found for token.";
        if (!temporarilyUnavailable) errorCount += 1;
        logger.warn(temporarilyUnavailable ? "[BUY_SIGNAL_SKIPPED_UNAVAILABLE]" : "[BUY_SIGNAL_REJECTED]", {
          tokenAddress,
          error: message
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
    const runtime = await strategyRuntimeConfigService.resolve();
    const config = runtime.buyStrategy;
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
      resolvedStrategy: {
        strategyConfigVersionId: runtime.strategyConfigVersionId,
        version: runtime.strategyVersion,
        name: runtime.strategyName,
        source: runtime.strategySource,
        hash: runtime.strategyHash,
        learnedOverridesApplied: runtime.learnedOverridesApplied,
        hardSafetyLimits: runtime.hardSafetyLimits
      },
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
