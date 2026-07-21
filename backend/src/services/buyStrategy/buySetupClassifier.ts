import type { BuyStrategyConfig } from "../../config/buyStrategyConfig.js";
import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";
import { getBuyPressure, getMarketCap, getPairAgeMinutes } from "./marketSnapshotService.js";
import type { BuySetupType, SmartWalletConfirmation } from "./types.js";

export function classifyBuySetup(pair: NormalizedDexPair, smartWallet: SmartWalletConfirmation, config: BuyStrategyConfig): BuySetupType {
  const marketCap = getMarketCap(pair) ?? 0;
  const ageMinutes = getPairAgeMinutes(pair);
  const pressure = getBuyPressure(pair);

  const earlyMomentum =
    ageMinutes !== null &&
    ageMinutes >= config.minPairAgeMinutes &&
    ageMinutes <= config.preferredMaxPairAgeHours * 60 &&
    marketCap >= config.minMarketCapUsd &&
    marketCap <= config.preferredMaxMarketCapUsd &&
    (pair.liquidityUsd ?? 0) >= config.minLiquidityUsd &&
    pair.volume5m >= config.minVolume5mUsd &&
    pair.volume1h >= config.minVolume1hUsd &&
    pressure.total5m >= config.min5mTxns &&
    pressure.buySellRatio5m >= config.minBuySellRatio5m &&
    pair.priceChange5m > 0 &&
    pair.priceChange5m <= config.maxPriceChange5m &&
    pair.priceChange1h > 0 &&
    smartWallet.buys30m >= config.minSmartWalletBuys30m &&
    smartWallet.sells30m <= config.maxSmartWalletSells30m;

  if (earlyMomentum) return "EARLY_MOMENTUM";

  const smartWalletConfirmation =
    (smartWallet.buys30m >= config.minSmartWalletBuys30m || smartWallet.buys2h >= config.minSmartWalletBuys2h) &&
    smartWallet.netFlowUsd >= config.minSmartWalletNetFlowUsd &&
    (smartWallet.averageWalletScore ?? 0) >= config.minAvgSmartWalletScore &&
    smartWallet.sells30m <= config.maxSmartWalletSells30m &&
    (pair.liquidityUsd ?? 0) >= config.minLiquidityUsd &&
    pair.volume1h >= config.minVolume1hUsd &&
    pair.priceChange5m <= config.maxPriceChange5m;

  if (smartWalletConfirmation) return "SMART_WALLET_CONFIRMATION";

  const pullbackReentry =
    (pair.priceChange1h >= config.minPriceChange1h || pair.priceChange6h >= 40) &&
    pair.priceChange5m >= config.minPriceChange5m &&
    pair.priceChange5m <= 40 &&
    (pair.liquidityUsd ?? 0) >= config.preferredLiquidityUsd &&
    pair.volume1h >= config.minVolume1hUsd &&
    pressure.buySellRatio5m >= config.minBuySellRatio5m &&
    smartWallet.netFlowUsd >= 0 &&
    smartWallet.sells30m <= config.maxSmartWalletSells30m;

  if (pullbackReentry) return "PULLBACK_REENTRY";

  return "NONE";
}
