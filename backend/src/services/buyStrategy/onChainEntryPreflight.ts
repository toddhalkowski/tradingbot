import type { BuyStrategyConfig } from "../../config/buyStrategyConfig.js";
import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";
import type { MarketIntelligence } from "./marketIntelligenceService.js";
import { getMarketCap, getPairAgeMinutes } from "./marketSnapshotService.js";

/**
 * Paid on-chain checks are the final entry-verification step. A candidate must
 * first pass the checks that can be answered from free DEX and persisted market
 * data so scarce provider calls are not spent on obvious rejections.
 */
export function passesFreeOnChainPreflight(
  pair: NormalizedDexPair,
  config: BuyStrategyConfig,
  intelligence: MarketIntelligence
) {
  const marketCap = getMarketCap(pair);
  const ageMinutes = getPairAgeMinutes(pair);
  const liquidity = pair.liquidityUsd ?? 0;
  const transactions5m = pair.buys5m + pair.sells5m;
  const buySellRatio5m = pair.buys5m / Math.max(pair.sells5m, 1);

  return pair.chainId === "solana" &&
    Boolean(pair.priceUsd && pair.pairAddress && pair.tokenAddress) &&
    marketCap !== null &&
    marketCap >= config.minMarketCapUsd &&
    marketCap <= config.maxBuyMarketCapUsd &&
    liquidity >= config.preferredLiquidityUsd &&
    pair.volume5m >= config.minVolume5mUsd * 1.5 &&
    pair.volume1h >= config.minVolume1hUsd &&
    pair.volume5m / Math.max(liquidity, 1) >= config.minVolume5mLiquidityRatio &&
    pair.volume1h / Math.max(liquidity, 1) >= config.minVolume1hLiquidityRatio &&
    transactions5m >= config.min5mTxns * 3 &&
    buySellRatio5m >= config.minBuySellRatio5m &&
    pair.priceChange5m >= config.minPriceChange5m &&
    pair.priceChange5m <= config.maxPriceChange5m &&
    (ageMinutes === null || (
      ageMinutes >= config.minPairAgeMinutes &&
      ageMinutes <= config.maxPairAgeHours * 60
    )) &&
    // Participant pagination is reserved for candidates that have already
    // satisfied the complete free persistent-breakout confirmation.
    intelligence.sampleCount >= 4 &&
    intelligence.breakoutPersistenceObservations >= 3 &&
    intelligence.flowQuality === "healthy" &&
    intelligence.buyPressure >= 0.58 &&
    (intelligence.buyPressureChange ?? -1) >= -0.04 &&
    intelligence.positiveBuyPressureObservations >= 3 &&
    (intelligence.volumeRetentionRatio ?? 0) >= 0.6 &&
    (intelligence.volumeAcceleration ?? 0) >= 0.8 &&
    (intelligence.priceAcceleration ?? -100) >= -4 &&
    (intelligence.liquidityChangePercent ?? 0) > -10 &&
    intelligence.regime !== "DISTRIBUTION" &&
    intelligence.regime !== "LIQUIDITY_COLLAPSE" &&
    intelligence.solRegime !== "RISK_OFF" &&
    intelligence.memeMarketRegime !== "RISK_OFF";
}
