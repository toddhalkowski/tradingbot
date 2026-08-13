import { buySignalRepository } from "../../db/repositories/buySignalRepository.js";
import { paperAccountRepository } from "../../db/repositories/paperAccountRepository.js";
import { tradeFeatureSnapshotRepository } from "../../db/repositories/tradeFeatureSnapshotRepository.js";
import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";
import { logger } from "../../utils/logger.js";
import type { FeatureSnapshot } from "./types.js";
import { getLatestMarketIntelligence } from "../buyStrategy/marketIntelligenceService.js";
import { strategyRuntimeConfigService } from "./strategyRuntimeConfigService.js";
import { classifyLearningRegime } from "./learningRegimeService.js";
import { validatedOnChainFeatureService } from "./validatedOnChainFeatureService.js";

function safeRatio(numerator?: number | null, denominator?: number | null) {
  if (!numerator || !denominator || denominator === 0) return null;
  return numerator / denominator;
}

function total(...values: Array<number | null | undefined>) {
  return values.reduce<number>((sum, value) => sum + (Number(value) || 0), 0);
}

export const tradeFeatureSnapshotService = {
  async buildEntrySnapshot(input: {
    paperPositionId: string;
    buySignalId?: string | null;
    pair: NormalizedDexPair;
    strategyConfigVersionId?: string | null;
  }): Promise<FeatureSnapshot> {
    const signal = input.buySignalId ? await buySignalRepository.find(input.buySignalId) : null;
    const account = await paperAccountRepository.getActive();
    // A V5 position must retain V5's identity even while V3 remains the active
    // runtime control. Falling back to resolve() here previously stamped V5
    // entry snapshots with the active V3 hash.
    const runtime = input.strategyConfigVersionId
      ? await strategyRuntimeConfigService.resolveForConfig(input.strategyConfigVersionId)
      : await strategyRuntimeConfigService.resolve();
    const buyConfig = runtime.buyStrategy;
    const paperConfig = runtime.paperTrading;
    const marketCap = input.pair.marketCap ?? input.pair.fdv ?? 0;
    const liquidity = input.pair.liquidityUsd ?? 0;
    const intelligence = getLatestMarketIntelligence(input.pair.tokenAddress);
    const decisionNarrative = (signal?.decisionContextJson?.narrative as Record<string, unknown> | undefined) ?? {};
    const learningRegime = classifyLearningRegime({
      solRegime: intelligence?.solRegime,
      memeMarketRegime: intelligence?.memeMarketRegime,
      pairAgeMinutes: signal?.pairAgeMinutes,
      priceChange5m: input.pair.priceChange5m,
      volumeAcceleration: intelligence?.volumeAcceleration,
      buyPressure: intelligence?.buyPressure,
      liquidityChangePercent: intelligence?.liquidityChangePercent
    });
    const validatedOnChain = await validatedOnChainFeatureService.forEntry(
      input.pair.tokenAddress,
      intelligence?.actualUniqueParticipants5m ?? null
    );
    const market = {
      priceUsd: input.pair.priceUsd,
      marketCap: input.pair.marketCap,
      fdv: input.pair.fdv,
      liquidityUsd: input.pair.liquidityUsd,
      liquidityToMarketCapRatio: safeRatio(liquidity, marketCap),
      volume5m: input.pair.volume5m,
      volume1h: input.pair.volume1h,
      volume6h: input.pair.volume6h,
      volume24h: input.pair.volume24h,
      volumeToLiquidityRatio5m: safeRatio(input.pair.volume5m, liquidity),
      volumeToLiquidityRatio1h: safeRatio(input.pair.volume1h, liquidity),
      buys5m: input.pair.buys5m,
      sells5m: input.pair.sells5m,
      buys1h: input.pair.buys1h,
      sells1h: input.pair.sells1h,
      totalTxns5m: total(input.pair.buys5m, input.pair.sells5m),
      totalTxns1h: total(input.pair.buys1h, input.pair.sells1h),
      buySellRatio5m: safeRatio(input.pair.buys5m, input.pair.sells5m || 1),
      buySellRatio1h: safeRatio(input.pair.buys1h, input.pair.sells1h || 1),
      buyPressure5m: safeRatio(input.pair.buys5m, total(input.pair.buys5m, input.pair.sells5m)),
      buyPressure1h: safeRatio(input.pair.buys1h, total(input.pair.buys1h, input.pair.sells1h)),
      priceChange5m: input.pair.priceChange5m,
      priceChange1h: input.pair.priceChange1h,
      priceChange6h: input.pair.priceChange6h,
      priceChange24h: input.pair.priceChange24h,
      pairAgeMinutes: signal?.pairAgeMinutes ?? null,
      dexId: input.pair.dexId,
      hasWebsite: Boolean(input.pair.websiteUrl),
      hasTwitter: Boolean(input.pair.twitterUrl),
      hasTelegram: Boolean(input.pair.telegramUrl),
      hasImage: Boolean(input.pair.imageUrl),
      boostAmount: input.pair.boostAmount ?? 0
      ,
      rollingRegime: intelligence?.regime ?? "unknown",
      rollingSampleCount: intelligence?.sampleCount ?? 0,
      rollingPriceTrendPercent: intelligence?.priceTrendPercent ?? null,
      rollingVolumeAcceleration: intelligence?.volumeAcceleration ?? null,
      rollingVolumeRetentionRatio: intelligence?.volumeRetentionRatio ?? null,
      rollingBuyPressureChange: intelligence?.buyPressureChange ?? null,
      positiveBuyPressureObservations: intelligence?.positiveBuyPressureObservations ?? 0,
      breakoutPersistenceObservations: intelligence?.breakoutPersistenceObservations ?? 0,
      recentWindowSampleCount: intelligence?.recentWindowSampleCount ?? 0,
      recentBreakoutObservations: intelligence?.recentBreakoutObservations ?? 0,
      recentPositiveBuyPressureObservations: intelligence?.recentPositiveBuyPressureObservations ?? 0,
      recentLiquidityChangePercent: intelligence?.recentLiquidityChangePercent ?? null,
      recentVolumeRetentionRatio: intelligence?.recentVolumeRetentionRatio ?? null,
      rollingPriceAcceleration: intelligence?.priceAcceleration ?? null,
      rollingLiquidityChangePercent: intelligence?.liquidityChangePercent ?? null,
      orderFlowQuality: intelligence?.flowQuality ?? "unknown",
      candidateMarketBreadth: intelligence?.marketBreadth ?? "unknown",
      solMarketRegime: intelligence?.solRegime ?? "UNKNOWN",
      solPriceChange5m: intelligence?.solPriceChange5m ?? null,
      solPriceChange1h: intelligence?.solPriceChange1h ?? null,
      memeMarketRegime: intelligence?.memeMarketRegime ?? "UNKNOWN",
      actualUniqueParticipants5m: validatedOnChain.actualUniqueParticipants5m,
      rawObservedUniqueParticipants5m: intelligence?.actualUniqueParticipants5m ?? null,
      trackedUniqueBuyers15m: intelligence?.trackedUniqueBuyers15m ?? 0,
      trackedUniqueSellers15m: intelligence?.trackedUniqueSellers15m ?? 0,
      holderChange: intelligence?.holderChange ?? null,
      validatedHolderConcentrationChange: validatedOnChain.validatedHolderConcentrationChange,
      onChainValidation: validatedOnChain.validation,
      holderFlow: intelligence?.holderFlow ?? "UNKNOWN",
      contextualConfidencePercent: intelligence?.confidencePercent ?? null
      ,narrativeConfirmed: decisionNarrative.confirmed === true
      ,xExactTokenEvidence: decisionNarrative.confirmed === true && Number(decisionNarrative.uniqueAuthorCount ?? 0) >= 2
      ,xUniqueAuthorCount: Number(decisionNarrative.uniqueAuthorCount ?? 0)
      ,learningRegime
      ,learningRegimeKey: learningRegime.key
    };
    const smartWallet = {
      smartWalletBuys15m: signal?.smartWalletBuys15m ?? 0,
      smartWalletBuys30m: signal?.smartWalletBuys30m ?? 0,
      smartWalletBuys2h: signal?.smartWalletBuys2h ?? 0,
      smartWalletSells15m: 0,
      smartWalletSells30m: signal?.smartWalletSells30m ?? 0,
      smartWalletSells2h: signal?.smartWalletSells2h ?? 0,
      smartWalletNetFlowUsd: signal?.smartWalletNetFlowUsd ?? 0,
      averageSmartWalletScore: signal?.averageSmartWalletScore ?? null,
      highestSmartWalletScore: signal?.highestSmartWalletScore ?? null,
      smartWalletBuyerCount: signal?.smartWalletBuys30m ?? 0,
      smartWalletSellerCount: signal?.smartWalletSells30m ?? 0,
      topWalletBoughtCount: signal?.smartWalletBuys2h ?? 0,
      topWalletSoldCount: signal?.smartWalletSells2h ?? 0,
      averageParserConfidence: null,
      strongestWalletLabel: signal?.smartWalletConfirmationLevel ?? "none",
      strongestWalletScore: signal?.highestSmartWalletScore ?? null
    };
    const strategy = {
      setupType: signal?.setupType ?? "UNKNOWN",
      buyScore: signal?.buyScore ?? 0,
      recommendation: signal?.recommendation ?? "UNKNOWN",
      marketCapScore: signal?.marketCapScore ?? 0,
      liquidityScore: signal?.liquidityScore ?? 0,
      volumeScore: signal?.volumeScore ?? 0,
      transactionScore: signal?.transactionScore ?? 0,
      momentumScore: signal?.momentumScore ?? 0,
      pairAgeScore: signal?.pairAgeScore ?? 0,
      smartWalletScore: signal?.smartWalletScore ?? 0,
      dataQualityScore: signal?.dataQualityScore ?? 0,
      riskPenalty: signal?.riskPenalty ?? 0,
      suggestedPositionUsd: signal?.suggestedPositionUsd ?? null,
      stopLossPercent: signal?.sellPlan.plannedStopLossPercent ?? paperConfig.stopLossPercent,
      takeProfit1Multiple: signal?.sellPlan.plannedTakeProfit1Percent !== null && signal?.sellPlan.plannedTakeProfit1Percent !== undefined
        ? 1 + signal.sellPlan.plannedTakeProfit1Percent / 100 : paperConfig.tp1Multiple,
      takeProfit2Multiple: signal?.sellPlan.plannedTakeProfit2Percent !== null && signal?.sellPlan.plannedTakeProfit2Percent !== undefined
        ? 1 + signal.sellPlan.plannedTakeProfit2Percent / 100 : paperConfig.tp2Multiple,
      takeProfit3Multiple: signal?.sellPlan.plannedTakeProfit3Percent !== null && signal?.sellPlan.plannedTakeProfit3Percent !== undefined
        ? 1 + signal.sellPlan.plannedTakeProfit3Percent / 100 : paperConfig.tp3Multiple,
      takeProfit1SellPercent: signal?.sellPlan.plannedTakeProfit1SizePercent ?? paperConfig.tp1SellPercent,
      takeProfit2SellPercent: signal?.sellPlan.plannedTakeProfit2SizePercent ?? paperConfig.tp2SellPercent,
      takeProfit3SellPercent: signal?.sellPlan.plannedTakeProfit3SizePercent ?? paperConfig.tp3SellPercent,
      moonbagPercent: signal?.sellPlan.plannedMoonbagPercent ?? paperConfig.moonbagPercent,
      trailingStopSettings: {
        activationPercent: paperConfig.trailingStopActivationPercent,
        distancePercent: paperConfig.trailingStopDistancePercent
      },
      strategyConfigVersion: input.strategyConfigVersionId
      ,
      completeEntryDecision: signal?.decisionContextJson ?? null
      ,
      resolvedStrategyHash: runtime.strategyHash,
      resolvedStrategyVersionId: runtime.strategyConfigVersionId,
      resolvedStrategyVersion: runtime.strategyVersion,
      learnedOverridesApplied: runtime.learnedOverridesApplied,
      resolvedBuyStrategy: runtime.buyStrategy,
      resolvedPaperTrading: runtime.paperTrading,
      hardSafetyLimits: runtime.hardSafetyLimits
    };
    const risk = {
      paperCashBalance: account?.cashBalanceUsd ?? null,
      paperOpenPositions: null,
      paperDailyBuys: null,
      paperDailyRealizedPnl: account?.realizedPnlUsd ?? null,
      paperExposureUsd: account?.openPositionValueUsd ?? null,
      tokenAlreadySeenBefore: false,
      tokenRecentlyRejected: false,
      tokenRecentlySold: false,
      currentMarketRegime: intelligence?.regime ?? "unknown"
    };
    return { market, smartWallet, strategy, risk, all: { ...market, ...smartWallet, ...strategy, ...risk } };
  },

  async recordEntrySnapshot(input: {
    paperPositionId: string;
    buySignalId?: string | null;
    tokenAddress: string;
    pairAddress: string;
    pair: NormalizedDexPair;
    strategyConfigVersionId?: string | null;
  }) {
    const snapshot = await this.buildEntrySnapshot(input);
    const saved = await tradeFeatureSnapshotRepository.upsert({
      paperPositionId: input.paperPositionId,
      buySignalId: input.buySignalId,
      strategyConfigVersionId: input.strategyConfigVersionId,
      tokenAddress: input.tokenAddress,
      pairAddress: input.pairAddress,
      snapshotType: "ENTRY",
      featuresJson: snapshot.all,
      marketFeaturesJson: snapshot.market,
      smartWalletFeaturesJson: snapshot.smartWallet,
      strategyFeaturesJson: snapshot.strategy,
      riskFeaturesJson: snapshot.risk
    });
    logger.info("[TRADE_FEATURE_SNAPSHOT_STORED]", { paperPositionId: input.paperPositionId, snapshotType: "ENTRY" });
    return saved;
  }
};
