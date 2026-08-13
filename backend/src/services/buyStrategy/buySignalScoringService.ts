import type { BuyStrategyConfig } from "../../config/buyStrategyConfig.js";
import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";
import { getBuyPressure, getMarketCap, getPairAgeMinutes } from "./marketSnapshotService.js";
import type { BuyRecommendation, BuyScoreBreakdown, SmartWalletConfirmation } from "./types.js";
import type { MarketIntelligence } from "./marketIntelligenceService.js";
import type { NarrativeConfirmation } from "./narrativeConfirmationService.js";

function clamp(value: number, min = 0, max = 100) {
  return Math.max(min, Math.min(max, value));
}

export function recommendationForScore(score: number, rejected: boolean): BuyRecommendation {
  if (rejected) return "REJECTED_RISK";
  if (score >= 90) return "BUY_NOW";
  if (score >= 80) return "STRONG_WATCH";
  if (score >= 70) return "WATCH";
  if (score >= 60) return "WAIT_FOR_CONFIRMATION";
  if (score >= 50) return "WEAK_WATCH";
  return "DO_NOT_BUY";
}

export function scoreBuySignal(
  pair: NormalizedDexPair,
  smartWallet: SmartWalletConfirmation,
  config: BuyStrategyConfig,
  intelligence?: MarketIntelligence,
  narrative?: NarrativeConfirmation
): BuyScoreBreakdown {
  const marketCap = getMarketCap(pair) ?? 0;
  const ageMinutes = getPairAgeMinutes(pair);
  const pressure = getBuyPressure(pair);
  const liquidityToMarketCap = marketCap > 0 && pair.liquidityUsd ? pair.liquidityUsd / marketCap : 0;

  const marketCapScore = marketCap >= config.preferredMinMarketCapUsd && marketCap <= config.preferredMaxMarketCapUsd
    ? 10
    : marketCap >= config.minMarketCapUsd && marketCap <= config.maxBuyMarketCapUsd
      ? 7
      : marketCap <= config.absoluteMaxMarketCapUsd
        ? 3
        : 0;

  const liquidityScore = clamp(
    ((pair.liquidityUsd ?? 0) / Math.max(config.preferredLiquidityUsd, 1)) * 9 +
    (liquidityToMarketCap >= 0.03 && liquidityToMarketCap <= 0.3 ? 6 : liquidityToMarketCap >= 0.01 ? 2 : 0),
    0,
    15
  );

  const volumeScore = clamp(
    (pair.volume5m / Math.max(config.minVolume5mUsd * 4, 1)) * 6 +
    (pair.volume1h / Math.max(config.minVolume1hUsd * 4, 1)) * 7 +
    (pair.volume24h / Math.max(config.minVolume24hUsd * 4, 1)) * 2,
    0,
    15
  );

  const transactionScore = clamp(
    (pressure.total5m / Math.max(config.min5mTxns * 3, 1)) * 5 +
    (pressure.total1h / Math.max(config.min1hTxns * 3, 1)) * 3 +
    (pressure.buySellRatio5m / 2) * 2,
    0,
    10
  );

  const momentumScore = clamp(
    (pair.priceChange5m >= config.minPriceChange5m && pair.priceChange5m <= 40 ? 5 : pair.priceChange5m > 0 ? 2 : 0) +
    (pair.priceChange1h >= config.minPriceChange1h && pair.priceChange1h <= 150 ? 5 : pair.priceChange1h > 0 ? 2 : 0),
    0,
    10
  );

  const pairAgeScore = ageMinutes === null
    ? 1
    : ageMinutes >= config.preferredMinPairAgeMinutes && ageMinutes <= config.preferredMaxPairAgeHours * 60
      ? 10
      : ageMinutes >= config.minPairAgeMinutes && ageMinutes <= config.maxPairAgeHours * 60
        ? 6
        : 0;

  const smartWalletScore = clamp(
    (smartWallet.buys30m >= config.minSmartWalletBuys30m ? 8 : smartWallet.buys30m * 3) +
    (smartWallet.buys2h >= config.minSmartWalletBuys2h ? 4 : 0) +
    ((smartWallet.averageWalletScore ?? 0) >= config.minAvgSmartWalletScore ? 4 : 0) +
    ((smartWallet.highestWalletScore ?? 0) >= 80 ? 2 : 0) +
    (smartWallet.netFlowUsd >= config.minSmartWalletNetFlowUsd ? 2 : 0) +
    (smartWallet.solanaTrackerKnownWalletOverlap >= 1 ? 4 : 0) +
    (smartWallet.solanaTrackerKnownWalletOverlap >= 2 ? 4 : 0) +
    ((smartWallet.solanaTrackerBestScoreHint ?? 0) >= 75 ? 2 : 0) +
    (smartWallet.solanaTrackerFirstBuyerCount > 0 ? 1 : 0),
    0,
    20
  );

  const dataQualityScore = clamp(
    (pair.priceUsd ? 2 : 0) +
    (pair.liquidityUsd ? 2 : 0) +
    (marketCap ? 2 : 0) +
    (pair.pairCreatedAt ? 1 : 0) +
    (pair.volume5m !== undefined ? 1 : 0) +
    (pair.buys5m + pair.sells5m > 0 ? 1 : 0) +
    ((smartWallet.averageParserConfidence ?? 100) >= config.minSmartWalletParserConfidence ? 1 : 0),
    0,
    10
  );

  const riskPenalty = clamp(
    (pair.priceChange5m > config.maxPriceChange5m * 0.75 ? 8 : 0) +
    (pair.priceChange1h > config.maxPriceChange1h * 0.75 ? 8 : 0) +
    (liquidityToMarketCap > 0 && liquidityToMarketCap < 0.02 ? 8 : 0) +
    (pressure.buySellRatio5m > config.maxBuySellRatioSuspicious ? 4 : 0) +
    (smartWallet.sells30m > 0 ? smartWallet.sells30m * 4 : 0),
    0,
    30
  );

  // Completeness is a prerequisite for making a decision, not evidence that the
  // trade itself is attractive. It remains visible for diagnostics but no longer
  // inflates the opportunity score.
  const marketIntelligenceScore = intelligence?.scoreAdjustment ?? 0;
  // X is deliberately a small supporting adjustment. It cannot bypass the
  // independent market-quality gate or create a purchase by itself.
  const narrativeScore = narrative?.confirmed
    ? clamp((narrative.score ?? 0) / 20, 0, 5)
    : 0;
  const buyScore = Math.round(clamp(
    marketCapScore +
    liquidityScore +
    volumeScore +
    transactionScore +
    momentumScore +
    pairAgeScore +
    smartWalletScore +
    narrativeScore +
    marketIntelligenceScore -
    riskPenalty,
    0,
    100
  ));

  return {
    marketCapScore: Math.round(marketCapScore),
    liquidityScore: Math.round(liquidityScore),
    volumeScore: Math.round(volumeScore),
    transactionScore: Math.round(transactionScore),
    momentumScore: Math.round(momentumScore),
    pairAgeScore: Math.round(pairAgeScore),
    smartWalletScore: Math.round(smartWalletScore),
    narrativeScore: Math.round(narrativeScore),
    dataQualityScore: Math.round(dataQualityScore),
    marketIntelligenceScore: Math.round(marketIntelligenceScore),
    riskPenalty: Math.round(riskPenalty),
    buyScore
  };
}
