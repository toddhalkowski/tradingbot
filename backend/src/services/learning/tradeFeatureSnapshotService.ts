import { getBuyStrategyConfig } from "../../config/buyStrategyConfig.js";
import { getPaperTradingConfig } from "../../config/paperTradingConfig.js";
import { buySignalRepository } from "../../db/repositories/buySignalRepository.js";
import { paperAccountRepository } from "../../db/repositories/paperAccountRepository.js";
import { tradeFeatureSnapshotRepository } from "../../db/repositories/tradeFeatureSnapshotRepository.js";
import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";
import { logger } from "../../utils/logger.js";
import type { FeatureSnapshot } from "./types.js";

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
    const buyConfig = getBuyStrategyConfig();
    const paperConfig = getPaperTradingConfig();
    const marketCap = input.pair.marketCap ?? input.pair.fdv ?? 0;
    const liquidity = input.pair.liquidityUsd ?? 0;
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
      stopLossPercent: signal?.sellPlan.plannedStopLossPercent ?? buyConfig.defaultStopLossPercent,
      takeProfit1Multiple: buyConfig.takeProfit1Multiple,
      takeProfit2Multiple: buyConfig.takeProfit2Multiple,
      takeProfit3Multiple: buyConfig.takeProfit3Multiple,
      trailingStopSettings: {
        activationPercent: paperConfig.trailingStopActivationPercent,
        distancePercent: paperConfig.trailingStopDistancePercent
      },
      strategyConfigVersion: input.strategyConfigVersionId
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
      currentMarketRegime: "unknown"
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
