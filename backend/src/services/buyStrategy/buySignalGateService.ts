import type { BuyStrategyConfig } from "../../config/buyStrategyConfig.js";
import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";
import { getBuyPressure, getMarketCap, getPairAgeMinutes } from "./marketSnapshotService.js";
import type { BuyRiskState, BuySignalReason, SmartWalletConfirmation } from "./types.js";

const tokenBlacklist = new Set<string>();
const pairBlacklist = new Set<string>();

export function evaluateHardGates(input: {
  pair: NormalizedDexPair;
  config: BuyStrategyConfig;
  smartWallet: SmartWalletConfirmation;
  risk: BuyRiskState;
}) {
  const { pair, config, smartWallet, risk } = input;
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
  if (pressure.total5m < config.min5mTxns) reject("low_5m_txns", "5m transaction activity is below the minimum.");
  if (!marketCap) reject("missing_market_cap", "Market cap and FDV are both missing.");
  if (marketCap && marketCap < config.minMarketCapUsd) reject("market_cap_too_low", "Market cap is below configured minimum.");
  if (marketCap && marketCap > config.absoluteMaxMarketCapUsd) reject("market_cap_too_high", "Market cap is above absolute max buy range.");
  if (ageMinutes !== null && ageMinutes < config.minPairAgeMinutes) reject("pair_too_young", "Pair is too new for confirmation strategy.");
  if (ageMinutes !== null && ageMinutes > config.maxPairAgeHours * 60) reject("pair_too_old", "Pair is outside the normal entry-age window.");
  if (tokenBlacklist.has(pair.tokenAddress.toLowerCase())) reject("token_blacklisted", "Token is blacklisted.");
  if (pairBlacklist.has(pair.pairAddress.toLowerCase())) reject("pair_blacklisted", "Pair is blacklisted.");
  if (risk.hasOpenPosition) reject("existing_open_position", "There is already an open paper position for this token.");
  if (risk.openPositionCount >= config.maxOpenPositions) reject("max_open_positions", "Max open paper positions reached.");
  if (config.maxBuysPerDay > 0 && risk.buysToday >= config.maxBuysPerDay) reject("max_daily_buys", "Max daily paper buys reached.");
  if (risk.dailyLossUsd >= config.maxDailyLossUsd) reject("daily_loss_limit", "Daily loss limit reached.");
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
  if ((risk.solanaTrackerRiskReasons ?? []).some((reason) => /rug|honeypot|freeze|mint|blacklist|malicious/i.test(reason))) {
    reject("solanatracker_high_risk_reason", "SolanaTracker reported a high-risk token warning.");
  }
  if (risk.recentSellCooldownActive) reject("recent_sell_cooldown", "Token was recently sold by the strategy.");
  // A prior automated rejection is context, not a permanent hard gate. The worker
  // reevaluates candidates frequently, so treating it as a hard failure would
  // continually renew the cooldown and prevent a token from ever recovering.
  if (smartWallet.sells30m > config.maxSmartWalletSells30m || smartWallet.netFlowUsd < 0) reject("smart_wallets_net_selling", "Top smart wallets are net selling.");
  if (pair.priceChange5m > config.maxPriceChange5m) reject("price_too_overextended_5m", "5m price change is overextended.");
  if (pair.priceChange24h > config.maxPriceChange24hForNewBuy) reject("price_too_overextended_24h", "24h price change is too extended for a new buy signal.");
  if (liquidityToMarketCap !== null && liquidityToMarketCap < 0.01) reject("dangerous_liquidity_ratio", "Liquidity-to-market-cap ratio is below 1%.");
  if (pressure.buySellRatio5m < config.minBuySellRatio5m && pair.sells5m > pair.buys5m * 1.5) reject("sells_heavily_dominate", "Sell count heavily outweighs buy count.");
  if (pressure.buySellRatio5m > config.maxBuySellRatioSuspicious && pair.volume5m < config.minVolume5mUsd * 2) reject("suspicious_txn_pattern", "Buy/sell ratio looks suspicious relative to volume.");
  if ((smartWallet.averageParserConfidence ?? 100) < config.minSmartWalletParserConfidence) reject("low_parser_confidence", "Smart wallet parser confidence is too low.");

  return {
    passed: reasons.length === 0,
    reasons
  };
}
