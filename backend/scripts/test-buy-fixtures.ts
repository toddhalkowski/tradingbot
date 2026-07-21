import type { NormalizedDexPair } from "../src/integrations/dexScreener/dexScreenerTypes.js";
import type { SmartWalletConfirmation } from "../src/services/buyStrategy/types.js";

export function fixturePair(overrides: Partial<NormalizedDexPair> = {}): NormalizedDexPair {
  return {
    chainId: "solana",
    dexId: "raydium",
    pairAddress: "BuySignalPair111111111111111111111111111111",
    tokenAddress: "BuySignalToken111111111111111111111111111111",
    tokenName: "Buy Signal Fixture",
    tokenSymbol: "BSF",
    quoteTokenSymbol: "SOL",
    dexScreenerUrl: "https://dexscreener.com/solana/buy-signal-fixture",
    priceUsd: 0.000012,
    priceNative: "0.00000005",
    liquidityUsd: 60_000,
    liquidityBase: 1_000_000,
    liquidityQuote: 250,
    fdv: 850_000,
    marketCap: 800_000,
    volume5m: 8_000,
    volume1h: 55_000,
    volume6h: 180_000,
    volume24h: 360_000,
    buys5m: 48,
    sells5m: 18,
    buys1h: 250,
    sells1h: 105,
    buys24h: 1_100,
    sells24h: 760,
    priceChange5m: 12,
    priceChange1h: 68,
    priceChange6h: 140,
    priceChange24h: 280,
    boostAmount: 0,
    pairCreatedAt: new Date(Date.now() - 45 * 60_000),
    rawPayload: { fixture: true },
    ...overrides
  };
}

export function fixtureSmartWallet(overrides: Partial<SmartWalletConfirmation> = {}): SmartWalletConfirmation {
  return {
    buys15m: 2,
    buys30m: 3,
    buys2h: 4,
    sells30m: 0,
    sells2h: 0,
    netFlowUsd: 150,
    averageWalletScore: 84,
    highestWalletScore: 91,
    averageParserConfidence: 88,
    solanaTrackerCandidateCount: 0,
    solanaTrackerFirstBuyerCount: 0,
    solanaTrackerTopTraderCount: 0,
    solanaTrackerKnownWalletOverlap: 0,
    solanaTrackerBestScoreHint: null,
    confirmationLevel: "strong",
    ...overrides
  };
}
