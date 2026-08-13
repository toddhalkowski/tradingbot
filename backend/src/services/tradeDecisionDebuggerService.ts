import { getBuyStrategyConfig } from "../config/buyStrategyConfig.js";
import { buySignalReasonRepository } from "../db/repositories/buySignalReasonRepository.js";
import { buySignalRepository } from "../db/repositories/buySignalRepository.js";
import { tokenRepository } from "../db/repositories/tokenRepository.js";

type BuySignal = Awaited<ReturnType<typeof buySignalRepository.list>>[number];
type BuySignalReason = Awaited<ReturnType<typeof buySignalReasonRepository.listForSignal>>[number];
type LatestToken = Awaited<ReturnType<typeof tokenRepository.latest>>[number];

function asNumber(value: unknown) {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  if (typeof value === "object" && "toString" in value) {
    const parsed = Number(String(value));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function scoreComponents(signal: BuySignal) {
  return [
    { label: "Market cap", value: signal.marketCapScore, kind: "positive" },
    { label: "Liquidity", value: signal.liquidityScore, kind: "positive" },
    { label: "Volume", value: signal.volumeScore, kind: "positive" },
    { label: "Transactions", value: signal.transactionScore, kind: "positive" },
    { label: "Momentum", value: signal.momentumScore, kind: "positive" },
    { label: "Pair age", value: signal.pairAgeScore, kind: "positive" },
    { label: "Smart wallets", value: signal.smartWalletScore, kind: "positive" },
    { label: "Data quality", value: signal.dataQualityScore, kind: "positive" },
    { label: "Risk penalty", value: -Math.abs(signal.riskPenalty), kind: "penalty" }
  ];
}

function improvementFor(reason: BuySignalReason, signal: BuySignal) {
  const config = getBuyStrategyConfig();
  const current = {
    liquidityUsd: signal.liquidityUsd,
    marketCap: signal.marketCap ?? signal.fdv,
    volume5m: signal.volume5m,
    volume1h: signal.volume1h,
    total5mTxns: (signal.buys5m ?? 0) + (signal.sells5m ?? 0),
    pairAgeMinutes: signal.pairAgeMinutes,
    buySellRatio5m: signal.sells5m ? (signal.buys5m ?? 0) / Math.max(signal.sells5m, 1) : signal.buys5m ?? 0,
    smartWalletBuys30m: signal.smartWalletBuys30m,
    smartWalletSells30m: signal.smartWalletSells30m,
    smartWalletNetFlowUsd: signal.smartWalletNetFlowUsd,
    parserConfidence: signal.averageSmartWalletScore
  };

  const fixes: Record<string, string> = {
    wrong_chain: "Only Solana pairs are allowed by this strategy.",
    missing_price: "DEX Screener needs to provide a valid USD price.",
    missing_pair: "DEX Screener needs to provide a valid pair address.",
    missing_token: "DEX Screener needs to provide a base token address.",
    missing_liquidity: "DEX Screener needs to provide liquidity data.",
    liquidity_below_minimum: `Liquidity needs to be at least $${config.minLiquidityUsd.toLocaleString("en-US")}.`,
    missing_volume_5m: "DEX Screener needs to provide 5-minute volume.",
    missing_volume_1h: "DEX Screener needs to provide 1-hour volume.",
    low_5m_txns: `5-minute transactions need to reach at least ${config.min5mTxns}.`,
    missing_market_cap: "Market cap or FDV needs to be available.",
    market_cap_too_low: `Market cap needs to be at least $${config.minMarketCapUsd.toLocaleString("en-US")}.`,
    market_cap_too_high: `Market cap needs to be below $${config.absoluteMaxMarketCapUsd.toLocaleString("en-US")}.`,
    pair_too_young: `Pair age needs to be at least ${config.minPairAgeMinutes} minutes.`,
    pair_too_old: `Pair age needs to be under ${config.maxPairAgeHours} hours.`,
    token_blacklisted: "Remove the token from the blacklist only if you intentionally want to evaluate it again.",
    pair_blacklisted: "Remove the pair from the blacklist only if you intentionally want to evaluate it again.",
    existing_open_position: "Close the existing paper position before another entry can be considered.",
    max_open_positions: `Open paper positions need to drop below ${config.maxOpenPositions}.`,
    max_daily_buys: `Daily paper buys need to drop below ${config.maxBuysPerDay}.`,
    daily_loss_limit: `Daily loss needs to remain below $${config.maxDailyLossUsd.toLocaleString("en-US")}.`,
    portfolio_exposure_limit: `Paper portfolio exposure needs to stay below $${config.maxPortfolioMemeExposureUsd.toLocaleString("en-US")}.`,
    recent_sell_cooldown: `Wait for the ${config.tokenRebuyCooldownMinutes}-minute token rebuy cooldown to expire.`,
    failed_signal_cooldown: `Wait for the ${config.failedSignalCooldownMinutes}-minute failed-signal cooldown to expire.`,
    duplicate_token_identity: "Use the contract and pair address to verify identity. This strategy rejects same-name/same-symbol clones when an older stronger pair already exists.",
    smart_wallets_net_selling: "Top smart wallets need positive net flow and fewer recent sells.",
    missing_narrative_or_market_quality: "Needs either credible multi-author X narrative or exceptional liquidity, volume, transaction activity, and buy pressure.",
    price_too_overextended_5m: `5-minute price change needs to cool below ${config.maxPriceChange5m}%.`,
    falling_knife_5m: "Wait until the rolling five-minute decline improves above -12%. Volume cannot override an active crash.",
    downturn_not_recovered: "Wait for a later live observation confirming at least a 2% price recovery before entering the pullback.",
    price_too_overextended_24h: `24-hour price change needs to cool below ${config.maxPriceChange24hForNewBuy}%.`,
    dangerous_liquidity_ratio: "Liquidity-to-market-cap ratio needs to rise above 1%.",
    sells_heavily_dominate: `Buy/sell ratio needs to improve above ${config.minBuySellRatio5m}.`,
    suspicious_txn_pattern: "Buy/sell ratio needs healthier volume support.",
    low_parser_confidence: `Smart-wallet parser confidence needs to be at least ${config.minSmartWalletParserConfidence}%.`
  };

  return {
    reasonType: reason.reasonType,
    severity: reason.severity,
    message: reason.message,
    current,
    target: fixes[reason.reasonType] ?? "Improve the failed condition and run the strategy again."
  };
}

function generalNextStep(signal: BuySignal, failedReasons: BuySignalReason[]) {
  if (signal.paperTradeStatus === "PAPER_BOUGHT" || signal.paperPositionId) {
    return "Paper entry was created. Monitor sell rules, liquidity, smart-wallet exits, and trailing stops.";
  }
  if (signal.recommendation === "BUY_NOW" && signal.paperTradeStatus === "PAPER_EXECUTION_ERROR") {
    return "The signal qualified, but paper execution failed. Check paper-trading events and backend logs.";
  }
  if (signal.recommendation === "BUY_NOW") {
    return "The signal qualified. If no paper trade exists yet, the paper buy worker needs to process it.";
  }
  if (failedReasons.length > 0) return improvementFor(failedReasons[0], signal).target;
  if (signal.recommendation === "STRONG_WATCH") return "Needs one more confirmation push before BUY_NOW, usually score, liquidity, or smart-wallet confirmation.";
  if (signal.smartWalletConfirmationLevel === "none") return "Needs top smart-wallet confirmation before it can become a higher-quality entry.";
  return "Needs a higher score and cleaner risk profile before a paper entry is created.";
}

function decisionStatus(signal: BuySignal) {
  if (signal.paperTradeStatus === "PAPER_BOUGHT" || signal.paperPositionId) return "paper_entered";
  if (signal.recommendation === "BUY_NOW") return "qualified_not_entered";
  if (signal.recommendation === "REJECTED_RISK" || signal.recommendation === "DO_NOT_BUY") return "rejected";
  return "watching";
}

function explainSignal(signal: BuySignal, reasons: BuySignalReason[]) {
  const failedReasons = reasons.filter((reason) => reason.severity === "critical");
  const warnings = reasons.filter((reason) => reason.severity === "warning");
  const passedReasons = reasons.filter((reason) => reason.severity === "info");
  return {
    id: signal.id,
    type: "evaluated" as const,
    decisionStatus: decisionStatus(signal),
    enteredPaperTrade: signal.paperTradeStatus === "PAPER_BOUGHT" || Boolean(signal.paperPositionId),
    token: {
      name: signal.tokenName,
      symbol: signal.tokenSymbol,
      tokenAddress: signal.tokenAddress,
      pairAddress: signal.pairAddress,
      dexScreenerUrl: signal.dexScreenerUrl
    },
    recommendation: signal.recommendation,
    setupType: signal.setupType,
    buyScore: signal.buyScore,
    riskLevel: signal.riskLevel,
    status: signal.status,
    paperTradeStatus: signal.paperTradeStatus,
    rejectionReason: signal.rejectionReason,
    nextConditionToImprove: generalNextStep(signal, failedReasons),
    market: {
      priceUsd: signal.priceUsd,
      marketCap: signal.marketCap ?? signal.fdv,
      fdv: signal.fdv,
      liquidityUsd: signal.liquidityUsd,
      volume5m: signal.volume5m,
      volume1h: signal.volume1h,
      volume24h: signal.volume24h,
      buys5m: signal.buys5m,
      sells5m: signal.sells5m,
      buys1h: signal.buys1h,
      sells1h: signal.sells1h,
      priceChange5m: signal.priceChange5m,
      priceChange1h: signal.priceChange1h,
      pairAgeMinutes: signal.pairAgeMinutes
    },
    smartWalletConfirmation: {
      level: signal.smartWalletConfirmationLevel,
      buys15m: signal.smartWalletBuys15m,
      buys30m: signal.smartWalletBuys30m,
      buys2h: signal.smartWalletBuys2h,
      sells30m: signal.smartWalletSells30m,
      sells2h: signal.smartWalletSells2h,
      netFlowUsd: signal.smartWalletNetFlowUsd,
      averageWalletScore: signal.averageSmartWalletScore,
      highestWalletScore: signal.highestSmartWalletScore
    },
    scoreBreakdown: scoreComponents(signal),
    failedFilters: failedReasons.map((reason) => improvementFor(reason, signal)),
    riskGates: failedReasons,
    warnings,
    passedFilters: passedReasons,
    createdAt: signal.createdAt
  };
}

function explainUnevaluatedToken(token: LatestToken) {
  const pair = token.pairs[0];
  return {
    id: token.id,
    type: "not_evaluated" as const,
    decisionStatus: "not_evaluated",
    enteredPaperTrade: false,
    token: {
      name: token.name,
      symbol: token.symbol,
      tokenAddress: token.tokenAddress,
      pairAddress: pair?.pairAddress ?? null,
      dexScreenerUrl: pair?.dexScreenerUrl ?? null
    },
    recommendation: "NOT_EVALUATED",
    setupType: "N/A",
    buyScore: null,
    riskLevel: "not_checked",
    status: "not_evaluated",
    paperTradeStatus: "AWAITING_PAPER_EVALUATION",
    rejectionReason: "This token has been saved from DEX Screener but has not been evaluated by the buy strategy yet.",
    nextConditionToImprove: "Run the buy strategy or evaluate this token to get a full filter, risk-gate, score, and smart-wallet explanation.",
    market: {
      priceUsd: asNumber(pair?.priceUsd),
      marketCap: asNumber(pair?.marketCap ?? pair?.fdv),
      fdv: asNumber(pair?.fdv),
      liquidityUsd: asNumber(pair?.liquidityUsd),
      volume5m: asNumber(pair?.volume5m),
      volume1h: asNumber(pair?.volume1h),
      volume24h: asNumber(pair?.volume24h),
      buys5m: pair?.buys5m ?? null,
      sells5m: pair?.sells5m ?? null,
      buys1h: pair?.buys1h ?? null,
      sells1h: pair?.sells1h ?? null,
      priceChange5m: asNumber(pair?.priceChange5m),
      priceChange1h: asNumber(pair?.priceChange1h),
      pairAgeMinutes: pair?.pairCreatedAt ? Math.max(0, Math.floor((Date.now() - pair.pairCreatedAt.getTime()) / 60_000)) : null
    },
    smartWalletConfirmation: {
      level: "not_checked",
      buys15m: 0,
      buys30m: 0,
      buys2h: 0,
      sells30m: 0,
      sells2h: 0,
      netFlowUsd: 0,
      averageWalletScore: null,
      highestWalletScore: null
    },
    scoreBreakdown: [],
    failedFilters: [],
    riskGates: [],
    warnings: [{ reasonType: "not_evaluated", severity: "warning", message: "No buy-strategy decision exists for this token yet." }],
    passedFilters: [],
    createdAt: token.updatedAt.toISOString()
  };
}

export const tradeDecisionDebuggerService = {
  async list(limit = 80) {
    const cappedLimit = Math.min(Math.max(limit, 1), 120);
    const [signals, tokens] = await Promise.all([
      buySignalRepository.list({ limit: cappedLimit }),
      tokenRepository.latest(Math.min(30, cappedLimit))
    ]);
    const signalReasons = await Promise.all(signals.map(async (signal) => ({
      signalId: signal.id,
      reasons: await buySignalReasonRepository.listForSignal(signal.id)
    })));
    const reasonMap = new Map(signalReasons.map((item) => [item.signalId, item.reasons]));
    const evaluatedTokenAddresses = new Set(signals.map((signal) => signal.tokenAddress.toLowerCase()));
    const unevaluated = tokens
      .filter((token) => !evaluatedTokenAddresses.has(token.tokenAddress.toLowerCase()))
      .slice(0, 12)
      .map(explainUnevaluatedToken);
    const decisions = [
      ...signals.map((signal) => explainSignal(signal, reasonMap.get(signal.id) ?? [])),
      ...unevaluated
    ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    return {
      summary: {
        total: decisions.length,
        paperEntered: decisions.filter((decision) => decision.decisionStatus === "paper_entered").length,
        qualifiedNotEntered: decisions.filter((decision) => decision.decisionStatus === "qualified_not_entered").length,
        watching: decisions.filter((decision) => decision.decisionStatus === "watching").length,
        rejected: decisions.filter((decision) => decision.decisionStatus === "rejected").length,
        notEvaluated: decisions.filter((decision) => decision.decisionStatus === "not_evaluated").length
      },
      config: getBuyStrategyConfig(),
      decisions
    };
  }
};
