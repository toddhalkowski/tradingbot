import { simulatePaperSellFill } from "../src/services/paperExecutionSimulator.js";
import { evaluateSellSignal, type PairMetricSnapshotLike, type PaperPositionLike } from "../src/services/sellSignalEngine.js";

const position: PaperPositionLike = {
  id: "00000000-0000-0000-0000-000000000002",
  sourceWallet: "paper-smart-wallet",
  tokenAddress: "So11111111111111111111111111111111111111112",
  pairAddress: "pair-backtest",
  chainId: "solana",
  entryTs: new Date(Date.now() - 90 * 60_000),
  entryPriceUsd: 0.00001,
  quantity: 10_000_000,
  notionalUsd: 100,
  status: "PARTIAL",
  tp1Hit: true,
  peakPriceUsd: 0.00002,
  peakLiquidityUsd: 60_000
};

const snapshots: PairMetricSnapshotLike[] = [
  {
    tokenAddress: position.tokenAddress,
    pairAddress: position.pairAddress,
    chainId: "solana",
    priceUsd: 0.000019,
    liquidityUsd: 58_000,
    marketCap: 700_000,
    fdv: 720_000,
    volume5m: 7_000,
    volume1h: 42_000,
    volume24h: 300_000,
    buys5m: 28,
    sells5m: 21,
    buys1h: 160,
    sells1h: 95,
    priceChange5m: -2.5,
    priceChange1h: 12,
    smartWalletBuys5m: 1,
    smartWalletSells5m: 0,
    observedAt: new Date(Date.now() - 5 * 60_000)
  },
  {
    tokenAddress: position.tokenAddress,
    pairAddress: position.pairAddress,
    chainId: "solana",
    priceUsd: 0.0000158,
    liquidityUsd: 52_000,
    marketCap: 610_000,
    fdv: 630_000,
    volume5m: 8_500,
    volume1h: 51_000,
    volume24h: 340_000,
    buys5m: 18,
    sells5m: 31,
    buys1h: 130,
    sells1h: 122,
    priceChange5m: -10.4,
    priceChange1h: -18.1,
    smartWalletBuys5m: 0,
    smartWalletSells5m: 2,
    observedAt: new Date()
  }
];

let exit: ReturnType<typeof evaluateSellSignal> | null = null;
let fillPrice = 0;

for (const snapshot of snapshots) {
  const preview = evaluateSellSignal(position, snapshot, {
    buyClusterCount15m: snapshot.smartWalletBuys5m,
    sellClusterCount15m: snapshot.smartWalletSells5m
  }, new Date(snapshot.observedAt ?? new Date()));
  if (preview.action !== "HOLD") {
    exit = preview;
    fillPrice = simulatePaperSellFill(snapshot, preview.action).fillPriceUsd;
    break;
  }
}

console.log("Paper sell backtest fixture result:");
console.log(JSON.stringify({ exit, fillPrice }, null, 2));

if (!exit || exit.action !== "SELL_FULL") {
  throw new Error("Expected a SELL_FULL signal from the replay fixture.");
}

console.log("✅ Paper sell backtest fixture passed");
