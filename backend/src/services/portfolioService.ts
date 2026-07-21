import type { ChartPoint, Coin, PortfolioHolding, Trade } from "../../../shared/types.js";
import { paperOrderRepository } from "../db/repositories/paperOrderRepository.js";
import { paperPositionRepository } from "../db/repositories/paperPositionRepository.js";
import { paperAccountService } from "./paperTrading/paperAccountService.js";

function riskLevel(maxDrawdownPercent: number): Coin["riskLevel"] {
  const drawdown = Math.abs(maxDrawdownPercent);
  if (drawdown >= 35) return "Extreme";
  if (drawdown >= 20) return "High";
  if (drawdown >= 10) return "Medium";
  return "Low";
}

function paperCoin(position: Awaited<ReturnType<typeof paperPositionRepository.listPaperTrading>>[number]): Coin {
  return {
    id: position.tokenAddress,
    name: position.tokenName ?? position.tokenSymbol ?? "Paper Token",
    symbol: position.tokenSymbol ?? "N/A",
    contractAddress: position.tokenAddress,
    chainId: position.chainId,
    dexId: position.dexId ?? undefined,
    pairAddress: position.pairAddress,
    dexUrl: position.dexScreenerUrl ?? undefined,
    dataSource: "dexscreener",
    price: position.currentPriceUsd ?? position.entryPriceUsd,
    marketCap: position.currentMarketCap ?? position.entryMarketCap ?? 0,
    liquidity: position.currentLiquidityUsd ?? position.entryLiquidityUsd ?? 0,
    volume24h: (position.currentVolume1h ?? position.entryVolume1h ?? 0) * 24,
    change24h: position.unrealizedPnlPercent,
    holderCount: 0,
    smartWalletCount: Math.round(Math.max(0, Math.min(100, position.maxGainPercent))),
    riskLevel: riskLevel(position.maxDrawdownPercent),
    createdAt: position.openedAt ?? position.createdAt ?? new Date().toISOString(),
    updatedAt: position.updatedAt ?? new Date().toISOString()
  };
}

function paperHolding(position: Awaited<ReturnType<typeof paperPositionRepository.listPaperTrading>>[number]): PortfolioHolding {
  return {
    id: position.id,
    coinId: position.tokenAddress,
    amount: position.remainingTokenAmount,
    averageBuyPrice: position.averageEntryPriceUsd,
    currentPrice: position.currentPriceUsd ?? position.entryPriceUsd,
    realizedPnl: position.realizedPnlUsd,
    unrealizedPnl: position.unrealizedPnlUsd,
    createdAt: position.openedAt ?? position.createdAt ?? new Date().toISOString(),
    updatedAt: position.updatedAt ?? new Date().toISOString()
  };
}

function paperTrade(order: Awaited<ReturnType<typeof paperOrderRepository.list>>[number]): Trade {
  return {
    id: order.id,
    walletId: order.paperAccountId,
    coinId: order.tokenAddress,
    type: order.side === "SELL" ? "SELL" : "BUY",
    amount: order.filledTokenAmount ?? 0,
    price: order.simulatedFillPriceUsd ?? order.marketPriceUsd ?? 0,
    valueUsd: order.filledSizeUsd ?? order.requestedSizeUsd ?? 0,
    txHash: `paper-${order.id}`,
    executedAt: order.filledAt ?? order.createdAt,
    createdAt: order.createdAt
  };
}

function buildEquityChart(account: Awaited<ReturnType<typeof paperAccountService.summary>>["account"], trades: Trade[]): ChartPoint[] {
  const sorted = [...trades].sort((a, b) => new Date(a.executedAt).getTime() - new Date(b.executedAt).getTime());
  if (sorted.length === 0) {
    return [
      { label: "Start", value: account.startingBalanceUsd },
      { label: "Now", value: account.totalEquityUsd }
    ];
  }
  let value = account.startingBalanceUsd;
  const points: ChartPoint[] = [{ label: "Start", value }];
  for (const trade of sorted.slice(-20)) {
    value += trade.type === "SELL" ? 0 : 0;
    points.push({
      label: new Date(trade.executedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      value
    });
  }
  points.push({ label: "Now", value: account.totalEquityUsd });
  return points;
}

export const portfolioService = {
  async getPortfolio() {
    const [summary, openPositions, closedPositions, orders] = await Promise.all([
      paperAccountService.summary(),
      paperPositionRepository.listPaperTrading({ status: "open", limit: 500 }),
      paperPositionRepository.listPaperTrading({ status: "closed", limit: 500 }),
      paperOrderRepository.list(500)
    ]);
    const holdings = openPositions.map(paperHolding);
    const coins = [...openPositions, ...closedPositions].map(paperCoin);
    const uniqueCoins = Array.from(new Map(coins.map((coin) => [coin.id, coin])).values());
    const trades = orders.filter((order) => order.status === "FILLED").map(paperTrade);
    const allocation = openPositions.map((position) => ({
      label: position.tokenSymbol ?? "N/A",
      value: position.remainingPositionSizeUsd
    }));

    return {
      holdings,
      coins: uniqueCoins,
      allocation,
      performanceChart: buildEquityChart(summary.account, trades),
      trades,
      openPositions: holdings,
      closedPositions: trades.filter((trade) => trade.type === "SELL"),
      paperAccount: summary.account,
      paperSummary: {
        openPositionCount: summary.openPositionCount,
        closedPositionCount: summary.closedPositionCount,
        winRate: summary.winRate,
        averageReturn: summary.averageReturn,
        bestTrade: summary.bestTrade,
        worstTrade: summary.worstTrade,
        totalPnlUsd: summary.totalPnlUsd
      },
      dataSource: "paper_trading"
    };
  }
};
