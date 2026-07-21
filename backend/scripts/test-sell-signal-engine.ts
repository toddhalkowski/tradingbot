import { evaluateSellSignal, type PairMetricSnapshotLike, type PaperPositionLike } from "../src/services/sellSignalEngine.js";

const now = new Date("2026-07-17T12:00:00.000Z");

function position(overrides: Partial<PaperPositionLike> = {}): PaperPositionLike {
  return {
    id: "00000000-0000-0000-0000-000000000001",
    sourceWallet: "paper-smart-wallet",
    tokenAddress: "So11111111111111111111111111111111111111112",
    pairAddress: "pair-test",
    chainId: "solana",
    entryTs: new Date(now.getTime() - 45 * 60_000),
    entryPriceUsd: 0.00001,
    quantity: 10_000_000,
    notionalUsd: 100,
    status: "OPEN",
    tp1Hit: false,
    peakPriceUsd: 0.00001,
    peakLiquidityUsd: 20_000,
    ...overrides
  };
}

function snapshot(overrides: Partial<PairMetricSnapshotLike> = {}): PairMetricSnapshotLike {
  return {
    tokenAddress: "So11111111111111111111111111111111111111112",
    pairAddress: "pair-test",
    chainId: "solana",
    priceUsd: 0.000012,
    liquidityUsd: 45_000,
    marketCap: 550_000,
    fdv: 600_000,
    volume5m: 8_000,
    volume1h: 55_000,
    volume24h: 320_000,
    buys5m: 42,
    sells5m: 15,
    buys1h: 220,
    sells1h: 90,
    priceChange5m: 12.4,
    priceChange1h: 48.1,
    smartWalletBuys5m: 2,
    smartWalletSells5m: 0,
    observedAt: now,
    ...overrides
  };
}

function assertSignal(name: string, actual: string, expected: string) {
  if (actual !== expected) {
    throw new Error(`${name}: expected ${expected}, received ${actual}`);
  }
  console.log(`✅ ${name}: ${expected}`);
}

const hardStop = evaluateSellSignal(position(), snapshot({ priceUsd: 0.0000087 }), { buyClusterCount15m: 0, sellClusterCount15m: 0 }, now);
assertSignal("hard stop", hardStop.signalType, "HARD_STOP_LOSS");

const tp1 = evaluateSellSignal(position(), snapshot({ priceUsd: 0.000017 }), { buyClusterCount15m: 0, sellClusterCount15m: 0 }, now);
assertSignal("first take profit", tp1.signalType, "TAKE_PROFIT_1");

const tp1Once = evaluateSellSignal(
  position({ tp1Hit: true, status: "PARTIAL", peakPriceUsd: 0.000017 }),
  snapshot({ priceUsd: 0.0000175 }),
  { buyClusterCount15m: 0, sellClusterCount15m: 0 },
  now
);
assertSignal("tp1 only once", tp1Once.signalType, "NO_SELL_SIGNAL");

const trailing = evaluateSellSignal(
  position({ tp1Hit: true, status: "PARTIAL", peakPriceUsd: 0.00002 }),
  snapshot({ priceUsd: 0.000016 }),
  { buyClusterCount15m: 0, sellClusterCount15m: 0 },
  now
);
assertSignal("trailing stop", trailing.signalType, "TRAILING_STOP");

const liquidity = evaluateSellSignal(
  position({ peakLiquidityUsd: 100_000 }),
  snapshot({ priceUsd: 0.000013, liquidityUsd: 60_000 }),
  { buyClusterCount15m: 0, sellClusterCount15m: 0 },
  now
);
assertSignal("liquidity emergency", liquidity.signalType, "LIQUIDITY_DROP");

const cluster = evaluateSellSignal(position(), snapshot({ priceUsd: 0.000014 }), { buyClusterCount15m: 0, sellClusterCount15m: 2 }, now);
assertSignal("tracked wallet sell cluster", cluster.signalType, "SMART_WALLET_SELL_CLUSTER");

const timeStop = evaluateSellSignal(
  position({ entryTs: new Date(now.getTime() - 130 * 60_000) }),
  snapshot({ priceUsd: 0.000011 }),
  { buyClusterCount15m: 0, sellClusterCount15m: 0 },
  now
);
assertSignal("time stop", timeStop.signalType, "TIME_STOP_NO_MOMENTUM");

console.log("Sell signal engine fixture results passed.");
