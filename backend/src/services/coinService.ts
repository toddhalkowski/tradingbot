import type { Coin, RiskLevel } from "../../../shared/types.js";
import { mockData } from "./mockDataFallback.js";
import { prisma } from "../db/client.js";

type DbCoin = Awaited<ReturnType<typeof getCoinRows>>[number];

function toNumber(value: { toString(): string } | number | null | undefined) {
  if (value === null || value === undefined) return 0;
  return Number(value.toString());
}

function toIso(value: Date | null | undefined) {
  return value ? value.toISOString() : new Date().toISOString();
}

function dbCoinToCoin(coin: DbCoin): Coin {
  return {
    id: coin.id,
    name: coin.name,
    symbol: coin.symbol,
    contractAddress: coin.contractAddress,
    chainId: coin.chainId ?? undefined,
    dexId: coin.dexId ?? undefined,
    pairAddress: coin.pairAddress ?? undefined,
    dexUrl: coin.dexUrl ?? undefined,
    dataSource: coin.dataSource === "dexscreener" ? "dexscreener" : "mock",
    priceNative: coin.priceNative ?? undefined,
    boosts: coin.boosts,
    pairCreatedAt: toIso(coin.pairCreatedAt),
    price: toNumber(coin.price),
    marketCap: toNumber(coin.marketCap),
    liquidity: toNumber(coin.liquidity),
    volume24h: toNumber(coin.volume24h),
    change24h: toNumber(coin.change24h),
    holderCount: null,
    holderCountSource: "unavailable",
    smartWalletCount: coin.smartWalletCount,
    riskLevel: coin.riskLevel as RiskLevel,
    createdAt: toIso(coin.createdAt),
    updatedAt: toIso(coin.lastIngestedAt ?? coin.updatedAt)
  };
}

async function getCoinRows() {
  return prisma.coin.findMany({
    orderBy: [
      { lastIngestedAt: "desc" },
      { volume24h: "desc" },
      { liquidity: "desc" }
    ]
  });
}

async function getCoinRow(id: string) {
  return prisma.coin.findFirst({
    where: {
      OR: [
        { id },
        { contractAddress: id },
        { pairAddress: id }
      ]
    }
  });
}

function buildChartFromCoin(coin: { price: number; change24h: number }) {
  const current = coin.price || 0;
  const start = current / (1 + (coin.change24h || 0) / 100 || 1);
  const labels = ["00:00", "04:00", "08:00", "12:00", "16:00", "20:00"];

  return labels.map((label, index) => ({
    label,
    value: start + (current - start) * (index / (labels.length - 1))
  }));
}

export const coinService = {
  async getCoins() {
    const coins = await getCoinRows();
    return coins.map(dbCoinToCoin);
  },

  async getCoinDetail(id: string) {
    const row = await getCoinRow(id);
    if (!row) return undefined;

    const coin = dbCoinToCoin(row);

    return {
      coin,
      recentBuys: [],
      recentSells: [],
      chart: buildChartFromCoin(coin),
      aiDecision: mockData.aiDecisions.find((decision) => decision.coinId === coin.id),
      riskWarnings: [
        "Coin data is read from PostgreSQL.",
        "PostgreSQL is refreshed from the public DEX Screener API.",
        "No wallet connection or trade execution is enabled."
      ]
    };
  }
};
