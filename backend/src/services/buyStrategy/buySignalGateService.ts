import type { BuyStrategyConfig } from "../../config/buyStrategyConfig.js";
import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";
import { getBuyPressure, getMarketCap, getPairAgeMinutes } from "./marketSnapshotService.js";
import type { BuyRiskState, BuySignalReason, SmartWalletConfirmation } from "./types.js";
import type { NarrativeConfirmation } from "./narrativeConfirmationService.js";
import type { MarketIntelligence } from "./marketIntelligenceService.js";

const tokenBlacklist = new Set<string>();
const pairBlacklist = new Set<string>();

export function evaluateHardGates(input: {
  pair: NormalizedDexPair;
  config: BuyStrategyConfig;
  smartWallet: SmartWalletConfirmation;
  narrative: NarrativeConfirmation;
  risk: BuyRiskState;
  downturnRecovery?: { confirmed: boolean; recoveryPercent: number | null };
  intelligence?: MarketIntelligence;
}) {
  const { pair, config, smartWallet, narrative, risk, downturnRecovery, intelligence } = input;
  const reasons: BuySignalReason[] = [];
  const marketCap = getMarketCap(pair);
  const ageMinutes = getPairAgeMinutes(pair);
  const pressure = getBuyPressure(pair);
  const liquidityToMarketCap = marketCap && pair.liquidityUsd ? pair.liquidityUsd / marketCap : null;

  const reject = (reasonType: string, message: string) => {
    reasons.push({ reasonType, severity: "critical", message });
  };

  if (pair.chainId !== "solana") reject("wrong_chain", "Only Solana pairs are evaluated.");
  if (!pair.priceUsd) reject("missing_price", "DEX Screener did not provide priceUsd.");
  if (!pair.pairAddress) reject("missing_pair", "DEX Screener did not provide a pair address.");
  if (!pair.tokenAddress) reject("missing_token", "DEX Screener did not provide a base token address.");
  if (pair.liquidityUsd === null || pair.liquidityUsd === undefined) reject("missing_liquidity", "DEX Screener did not provide liquidity.");
  if ((pair.liquidityUsd ?? 0) < config.minLiquidityUsd) reject("liquidity_below_minimum", `Liquidity is below $${config.minLiquidityUsd}.`);
  if (pair.volume5m === undefined || pair.volume5m === null) reject("missing_volume_5m", "DEX Screener did not provide 5m volume.");
  if (pair.volume1h === undefined || pair.volume1h === null) reject("missing_volume_1h", "DEX Screener did not provide 1h volume.");
  if (pair.volume5m < config.minVolume5mUsd) reject("volume_5m_below_minimum", `5m volume is below $${config.minVolume5mUsd}.`);
  if (pair.volume1h < config.minVolume1hUsd) reject("volume_1h_below_minimum", `1h volume is below $${config.minVolume1hUsd}.`);
  if (pair.liquidityUsd && pair.volume5m / pair.liquidityUsd < config.minVolume5mLiquidityRatio) {
    reject("volume_5m_low_vs_liquidity", `5m volume is below ${config.minVolume5mLiquidityRatio * 100}% of liquidity.`);
  }
  if (pair.liquidityUsd && pair.volume1h / pair.liquidityUsd < config.minVolume1hLiquidityRatio) {
    reject("volume_1h_low_vs_liquidity", `1h volume is below ${config.minVolume1hLiquidityRatio * 100}% of liquidity.`);
  }
  if (pressure.total5m < config.min5mTxns) reject("low_5m_txns", "5m transaction activity is below the minimum.");
  if (!marketCap) reject("missing_market_cap", "Market cap and FDV are both missing.");
  if (marketCap && marketCap < config.minMarketCapUsd) reject("market_cap_too_low", "Market cap is below configured minimum.");
  if (marketCap && marketCap > config.maxBuyMarketCapUsd) reject("market_cap_too_high", "Market cap is above the normal buy range.");
  if (ageMinutes !== null && ageMinutes < config.minPairAgeMinutes) reject("pair_too_young", "Pair is too new for confirmation strategy.");
  if (ageMinutes !== null && ageMinutes > config.maxPairAgeHours * 60) reject("pair_too_old", "Pair is outside the normal entry-age window.");
  if (tokenBlacklist.has(pair.tokenAddress.toLowerCase())) reject("token_blacklisted", "Token is blacklisted.");
  if (pairBlacklist.has(pair.pairAddress.toLowerCase())) reject("pair_blacklisted", "Pair is blacklisted.");
  if (risk.hasOpenPosition) reject("existing_open_position", "There is already an open paper position for this token.");
  if (risk.openPositionCount >= config.maxOpenPositions) reject("max_open_positions", "Max open paper positions reached.");
  if (config.maxBuysPerDay > 0 && risk.buysToday >= config.maxBuysPerDay) reject("max_daily_buys", "Max daily paper buys reached.");
  if (config.maxDailyLossUsd > 0 && risk.dailyLossUsd >= config.maxDailyLossUsd) {
    reject("daily_loss_limit", "Daily loss limit reached.");
  }
  if (risk.portfolioExposureUsd >= config.maxPortfolioMemeExposureUsd) reject("portfolio_exposure_limit", "Paper portfolio meme exposure limit reached.");
  if (risk.duplicateIdentityRisk) {
    reject("duplicate_token_identity", risk.duplicateIdentityReason ?? "Another token with the same name or symbol appears stronger. Possible clone/rug risk.");
  }
  if (risk.solanaTrackerRugged === true) {
    reject("solanatracker_rugged_token", "SolanaTracker risk data indicates this token may be rugged.");
  }
  if ((risk.solanaTrackerTopHolderPercent ?? 0) >= 35) {
    reject("holder_concentration_too_high", `SolanaTracker shows high top-holder concentration (${risk.solanaTrackerTopHolderPercent}%).`);
  }
  if (risk.creatorRisk === "HIGH") {
    reject("creator_wallet_high_risk", `Creator/deployer ownership is high-risk${risk.creatorHoldingPercent !== null ? ` (${risk.creatorHoldingPercent}%)` : ""}.`);
  }
  if (risk.connectedWalletRisk === "HIGH") {
    reject("connected_wallet_cluster_high_risk", "Connected or insider wallet concentration is high-risk.");
  }
  if ((risk.solanaTrackerRiskReasons ?? []).some((reason) => /rug|honeypot|freeze|mint|blacklist|malicious/i.test(reason))) {
    reject("solanatracker_high_risk_reason", "SolanaTracker reported a high-risk token warning.");
  }
  if (risk.rebuyBlockReason === "LIQUIDITY_COLLAPSE_PAIR") {
    reject("liquidity_collapse_pair_blocked", "This exact pair is permanently blocked after a prior liquidity-collapse exit. A genuinely new verified pool uses a different pair address.");
  } else if (risk.rebuyBlockReason === "TWO_LOSSES_24H") {
    reject("repeat_loser_24h_cooldown", "This token recorded at least two losses in 24 hours and is temporarily blocked for the remainder of that rolling window.");
  } else if (risk.rebuyBlockReason === "STOP_LOSS_6H") {
    reject("stop_loss_6h_cooldown", "This token stopped out within the last six hours.");
  } else if (risk.recentSellCooldownActive) {
    reject("recent_sell_cooldown", "Token was recently sold by the strategy.");
  }
  if (intelligence && intelligence.sampleCount < 3) {
    reject("insufficient_liquidity_history", "At least three live market snapshots are required before entry.");
  }
  if ((intelligence?.liquidityChangePercent ?? 0) <= -10) {
    reject("liquidity_deteriorating", `Liquidity fell ${Math.abs(intelligence?.liquidityChangePercent ?? 0).toFixed(1)}% during entry confirmation.`);
  }
  if ((intelligence?.fullWindowMaxLiquidityDrawdownPercent ?? 0) <= -10) {
    reject(
      "confirmation_window_liquidity_instability",
      `Liquidity suffered a ${Math.abs(intelligence?.fullWindowMaxLiquidityDrawdownPercent ?? 0).toFixed(1)}% peak-to-trough decline during the full confirmation window.`
    );
  }
  if (intelligence?.crashRecoveryCooldownActive) {
    reject(
      "crash_recovery_cooldown",
      `A five-minute crash below -12% occurred ${Math.max(0, intelligence.minutesSinceLastCrash ?? 0).toFixed(1)} minutes ago; one rebound candle cannot clear the 20-minute stability requirement.`
    );
  }
  // A prior automated rejection is context, not a permanent hard gate. The worker
  // reevaluates candidates frequently, so treating it as a hard failure would
  // continually renew the cooldown and prevent a token from ever recovering.
  if (smartWallet.sells30m > config.maxSmartWalletSells30m || smartWallet.netFlowUsd < 0) {
    reasons.push({
      reasonType: "smart_wallets_net_selling",
      severity: "warning",
      message: "Tracked wallets are net selling; this lowers confidence but does not independently reject the coin."
    });
  }
  if (pair.priceChange5m < -12) {
    reject("falling_knife_5m", "5m price change is below -12%; an active crash cannot be overridden by volume or wallet activity.");
  } else if (pair.priceChange5m < -5 && !downturnRecovery?.confirmed) {
    reject("downturn_not_recovered", "5m price change is between -5% and -12% without a confirmed 2% live-price recovery.");
  }
  if (pair.priceChange5m > config.maxPriceChange5m) reject("price_too_overextended_5m", "5m price change is overextended.");
  if (pair.priceChange24h > config.maxPriceChange24hForNewBuy) reject("price_too_overextended_24h", "24h price change is too extended for a new buy signal.");
  if (liquidityToMarketCap !== null && liquidityToMarketCap < 0.01) reject("dangerous_liquidity_ratio", "Liquidity-to-market-cap ratio is below 1%.");
  if (pressure.buySellRatio5m < config.minBuySellRatio5m && pair.sells5m > pair.buys5m * 1.5) reject("sells_heavily_dominate", "Sell count heavily outweighs buy count.");
  if (pressure.buySellRatio5m > config.maxBuySellRatioSuspicious && pair.volume5m < config.minVolume5mUsd * 2) reject("suspicious_txn_pattern", "Buy/sell ratio looks suspicious relative to volume.");
  if (intelligence?.flowQuality === "suspicious") {
    reject("suspicious_order_flow", "Transaction flow is extremely one-sided and dominated by very small implied trade sizes.");
  }
  if (intelligence?.regime === "LIQUIDITY_COLLAPSE") {
    reject("liquidity_collapsing", "Rolling observations show liquidity rapidly leaving the pair.");
  }
  if (intelligence?.regime === "DISTRIBUTION") {
    reject("distribution_detected", "Rolling observations show weakening buy pressure and active distribution.");
  }
  if (intelligence?.holderFlow === "SHRINKING" && (intelligence.holderChange ?? 0) <= -3) {
    reject("holder_base_shrinking", `Holder count fell by ${Math.abs(intelligence.holderChange ?? 0)} between candidate snapshots.`);
  }
  if (
    intelligence &&
    pair.buys5m >= 20 &&
    intelligence.actualUniqueParticipants5m !== null &&
    intelligence.actualUniqueParticipants5m / Math.max(pair.buys5m + pair.sells5m, 1) < 0.25
  ) {
    reject("low_unique_buyer_quality", "Buy activity appears repetitive rather than broadly distributed across buyers.");
  }
  if ((smartWallet.averageParserConfidence ?? 100) < config.minSmartWalletParserConfidence) {
    reasons.push({
      reasonType: "low_parser_confidence",
      severity: "warning",
      message: "Wallet parser confidence is low, so wallet information receives less weight."
    });
  }
  const marketQualityFallback =
    (pair.liquidityUsd ?? 0) >= config.preferredLiquidityUsd &&
    pair.volume5m >= config.minVolume5mUsd * 1.5 &&
    pressure.total5m >= config.min5mTxns * 3 &&
    pressure.buySellRatio5m >= config.minBuySellRatio5m;
  if (!marketQualityFallback) {
    reject(
      "insufficient_market_quality",
      "X narrative is supporting evidence only; the token did not independently meet the strong market-quality requirements."
    );
  } else if (!narrative.confirmed) {
    reasons.push({
      reasonType: "market_quality_fallback",
      severity: "warning",
      message: "Paper-only entry allowed by strong liquidity, volume, transaction activity, and buy pressure without narrative confirmation."
    });
  } else {
    reasons.push({
      reasonType: "x_narrative_support",
      severity: "info",
      message: `Fresh, exact-token X evidence supports the opportunity (narrative score ${narrative.score ?? 0}).`
    });
  }

  return {
    passed: !reasons.some((reason) => reason.severity === "critical"),
    reasons
  };
}
