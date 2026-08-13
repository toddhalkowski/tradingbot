import { getBuyStrategyConfig } from "../src/config/buyStrategyConfig.js";
import { evaluateHardGates } from "../src/services/buyStrategy/buySignalGateService.js";
import { observeMarketIntelligence, resetMarketIntelligence } from "../src/services/buyStrategy/marketIntelligenceService.js";
import { fixturePair, fixtureSmartWallet } from "./test-buy-fixtures.js";

const config = getBuyStrategyConfig();
const narrative = { confirmed: true, score: 70, uniqueAuthorCount: 3, displayName: "Test narrative" };
const risk = {
  hasOpenPosition: false,
  openPositionCount: 0,
  buysToday: 0,
  recentSellCooldownActive: false,
  rebuyBlockReason: null,
  recentLossCount24h: 0,
  failedSignalCooldownActive: false,
  dailyLossUsd: 0,
  portfolioExposureUsd: 0
};

resetMarketIntelligence();
const stabilityPair = fixturePair({ tokenAddress: "StableLiquidityToken", liquidityUsd: 30_000 });
observeMarketIntelligence(stabilityPair, 1_000);
observeMarketIntelligence(stabilityPair, 31_000);
const stableIntelligence = observeMarketIntelligence(stabilityPair, 61_000);

const insufficientHistory = evaluateHardGates({
  pair: stabilityPair,
  config,
  smartWallet: fixtureSmartWallet(),
  narrative,
  risk,
  intelligence: { ...stableIntelligence, sampleCount: 2 }
});

resetMarketIntelligence();
const decliningStart = fixturePair({ tokenAddress: "DecliningLiquidityToken", liquidityUsd: 30_000 });
observeMarketIntelligence(decliningStart, 1_000);
observeMarketIntelligence(decliningStart, 31_000);
const decliningPair = fixturePair({ tokenAddress: "DecliningLiquidityToken", liquidityUsd: 25_000 });
const decliningIntelligence = observeMarketIntelligence(decliningPair, 61_000);
const decliningLiquidity = evaluateHardGates({
  pair: decliningPair,
  config,
  smartWallet: fixtureSmartWallet(),
  narrative,
  risk,
  intelligence: decliningIntelligence
});

const collapsedPair = evaluateHardGates({
  pair: fixturePair(),
  config,
  smartWallet: fixtureSmartWallet(),
  narrative,
  risk: { ...risk, recentSellCooldownActive: true, rebuyBlockReason: "LIQUIDITY_COLLAPSE_PAIR" },
  intelligence: stableIntelligence
});

const badLiquidity = evaluateHardGates({
  pair: fixturePair({ liquidityUsd: 5_000 }),
  config,
  smartWallet: fixtureSmartWallet(),
  narrative,
  risk
});

const overextended = evaluateHardGates({
  pair: fixturePair({ priceChange5m: 120 }),
  config,
  smartWallet: fixtureSmartWallet(),
  narrative,
  risk
});

const fallingKnife = evaluateHardGates({
  pair: fixturePair({ priceChange5m: -40 }),
  config,
  smartWallet: fixtureSmartWallet(),
  narrative,
  risk,
  downturnRecovery: { confirmed: true, recoveryPercent: 5 }
});

const unconfirmedPullback = evaluateHardGates({
  pair: fixturePair({ priceChange5m: -8 }),
  config,
  smartWallet: fixtureSmartWallet(),
  narrative,
  risk,
  downturnRecovery: { confirmed: false, recoveryPercent: 1 }
});

const recoveredPullback = evaluateHardGates({
  pair: fixturePair({ priceChange5m: -8 }),
  config,
  smartWallet: fixtureSmartWallet(),
  narrative,
  risk,
  downturnRecovery: { confirmed: true, recoveryPercent: 2.5 }
});

const lowRelativeVolume = evaluateHardGates({
  pair: fixturePair({ liquidityUsd: 100_000, volume5m: 2_000, volume1h: 10_000 }),
  config,
  smartWallet: fixtureSmartWallet(),
  narrative,
  risk
});

const missingQualification = evaluateHardGates({
  pair: fixturePair(),
  config,
  smartWallet: fixtureSmartWallet({
    buys15m: 0,
    buys30m: 0,
    buys2h: 0,
    solanaTrackerKnownWalletOverlap: 0,
    confirmationLevel: "none"
  }),
  narrative: { confirmed: false, score: null, uniqueAuthorCount: 0, displayName: null },
  risk
});

const marketQualityFallback = evaluateHardGates({
  pair: fixturePair({
    liquidityUsd: Math.max(config.preferredLiquidityUsd, 30_000),
    volume5m: Math.max(config.minVolume5mUsd * 2, 2_000),
    buys5m: Math.max(config.min5mTxns * 3, 30),
    sells5m: 10
  }),
  config: { ...config, paperAllowMarketQualityWithoutConfirmation: true },
  smartWallet: fixtureSmartWallet({
    buys15m: 0,
    buys30m: 0,
    buys2h: 0,
    solanaTrackerKnownWalletOverlap: 0,
    confirmationLevel: "none"
  }),
  narrative: { confirmed: false, score: null, uniqueAuthorCount: 0, displayName: null },
  risk
});

if (badLiquidity.passed) throw new Error("Expected low-liquidity token to be rejected.");
if (insufficientHistory.passed || !insufficientHistory.reasons.some((reason) => reason.reasonType === "insufficient_liquidity_history")) {
  throw new Error("Expected fewer than three market snapshots to be rejected.");
}
if (decliningLiquidity.passed || !decliningLiquidity.reasons.some((reason) => reason.reasonType === "liquidity_deteriorating")) {
  throw new Error("Expected a 10%+ liquidity decline during confirmation to be rejected.");
}
if (collapsedPair.passed || !collapsedPair.reasons.some((reason) => reason.reasonType === "liquidity_collapse_pair_blocked")) {
  throw new Error("Expected a previously collapsed pair to remain blocked.");
}
if (overextended.passed) throw new Error("Expected overextended token to be rejected.");
if (fallingKnife.passed || !fallingKnife.reasons.some((reason) => reason.reasonType === "falling_knife_5m")) {
  throw new Error("Expected a -40% five-minute crash to be rejected regardless of recovery context.");
}
if (unconfirmedPullback.passed || !unconfirmedPullback.reasons.some((reason) => reason.reasonType === "downturn_not_recovered")) {
  throw new Error("Expected a moderate downturn without live recovery confirmation to be rejected.");
}
if (!recoveredPullback.passed) throw new Error("Expected a moderate pullback with confirmed live recovery to pass.");
if (lowRelativeVolume.passed) throw new Error("Expected volume that is weak relative to liquidity to be rejected.");
if (!missingQualification.passed) throw new Error("Strong independent market quality should pass without X or wallet confirmation.");
if (!missingQualification.reasons.some((reason) => reason.reasonType === "market_quality_fallback")) {
  throw new Error("Expected supporting-only market-quality context.");
}
if (!marketQualityFallback.passed) {
  throw new Error(`Expected strong market-quality paper fallback to pass: ${marketQualityFallback.reasons.map((reason) => reason.reasonType).join(", ")}`);
}
if (!marketQualityFallback.reasons.some((reason) => reason.reasonType === "market_quality_fallback" && reason.severity === "warning")) {
  throw new Error("Expected the market-quality fallback warning.");
}

const walletSellingIsContextOnly = evaluateHardGates({
  pair: fixturePair(),
  config,
  smartWallet: fixtureSmartWallet({ sells30m: 4, netFlowUsd: -100 }),
  narrative,
  risk
});
if (!walletSellingIsContextOnly.passed) throw new Error("Tracked-wallet selling should not independently reject a token.");
if (!walletSellingIsContextOnly.reasons.some((reason) => reason.reasonType === "smart_wallets_net_selling" && reason.severity === "warning")) {
  throw new Error("Expected tracked-wallet selling to remain visible as a warning.");
}

console.log("✅ Buy risk gates reject unsafe fixtures");
