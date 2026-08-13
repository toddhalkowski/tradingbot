import type { ChartPoint, Coin, PortfolioHolding, Trade } from "@shared/types";

export type PortfolioData = {
  holdings: PortfolioHolding[];
  coins: Coin[];
  allocation: Array<{ label: string; value: number }>;
  performanceChart: ChartPoint[];
  trades: Trade[];
  openPositions: PortfolioHolding[];
  closedPositions: Trade[];
  dataSource?: "paper_trading" | "paper_trading_unavailable" | "mock" | string;
  paperAccount?: {
    startingBalanceUsd: number;
    cashBalanceUsd: number;
    openPositionValueUsd: number;
    realizedPnlUsd: number;
    unrealizedPnlUsd: number;
    totalEquityUsd: number;
  };
  paperSummary?: {
    openPositionCount: number;
    closedPositionCount: number;
    winRate: number;
    averageReturn: number;
    bestTrade: number;
    worstTrade: number;
    totalPnlUsd: number;
  };
  executionFunding?: {
    availableCashUsd: number;
    cumulativeDepositsUsd: number;
    depositCount: number;
    latestDepositAt: string | null;
  };
  cohort?: {
    selected: "current" | "previous" | "all";
    strategyConfigVersionId: string | null;
    strategyVersion: number | null;
    strategyName: string;
    activatedAt: string | null;
    options: Array<{
      id: "current" | "previous" | "all";
      label: string;
      strategyConfigVersionId: string | null;
      strategyVersion: number | null;
    }>;
  };
};

export type PortfolioMode = "PAPER" | "WATCHLIST_ONLY" | "NOT_CONNECTED";

export type EnrichedPosition = {
  holding: PortfolioHolding;
  coin?: Coin;
  value: number;
  allocationPercent: number;
  unrealizedPercent: number;
  holdingTime: string;
  signalScore: number;
  riskLevel: string;
};

export function buildPortfolioModel(data: PortfolioData) {
  const openPositionValue = data.holdings.reduce((sum, holding) => sum + holding.amount * holding.currentPrice, 0);
  const totalValue = data.paperAccount?.totalEquityUsd ?? openPositionValue;
  const startingBalance = data.paperAccount?.startingBalanceUsd ?? totalValue;
  const totalUnrealized = data.paperAccount?.unrealizedPnlUsd ?? data.holdings.reduce((sum, holding) => sum + holding.unrealizedPnl, 0);
  const totalRealized = data.paperAccount?.realizedPnlUsd ?? data.holdings.reduce((sum, holding) => sum + holding.realizedPnl, 0);
  const openPositions = data.paperSummary?.openPositionCount ?? data.holdings.length;
  const positions: EnrichedPosition[] = data.holdings.map((holding) => {
    const coin = data.coins.find((item) => item.id === holding.coinId);
    const value = holding.amount * holding.currentPrice;
    const costBasis = holding.amount * holding.averageBuyPrice;
    const unrealizedPercent = costBasis > 0 ? (holding.unrealizedPnl / costBasis) * 100 : 0;
    return {
      holding,
      coin,
      value,
      allocationPercent: openPositionValue > 0 ? (value / openPositionValue) * 100 : 0,
      unrealizedPercent,
      holdingTime: "Paper",
      signalScore: coin?.smartWalletCount ?? 0,
      riskLevel: coin?.riskLevel ?? "Medium"
    };
  });

  const best = [...positions].sort((a, b) => b.unrealizedPercent - a.unrealizedPercent)[0];
  const worst = [...positions].sort((a, b) => a.unrealizedPercent - b.unrealizedPercent)[0];
  const winRate = data.paperSummary?.winRate ?? (positions.length > 0 ? (positions.filter((position) => position.holding.unrealizedPnl >= 0).length / positions.length) * 100 : 0);
  const averageRoi = data.paperSummary?.averageReturn ?? (positions.length > 0 ? positions.reduce((sum, position) => sum + position.unrealizedPercent, 0) / positions.length : 0);
  const exposureScore = Math.min(100, Math.round(positions.reduce((sum, position) => sum + position.allocationPercent * (position.riskLevel === "Extreme" ? 1.35 : position.riskLevel === "High" ? 1.15 : 0.85), 0)));
  const memeAllocation = totalValue > 0 ? (openPositionValue / totalValue) * 100 : 0;
  const highestConviction = [...positions].sort((a, b) => b.signalScore - a.signalScore)[0];
  const completedTrades = data.paperSummary?.closedPositionCount ?? data.closedPositions.length;
  const totalPnl = data.paperSummary?.totalPnlUsd ?? totalRealized + totalUnrealized;
  const bestClosedTrade = data.paperSummary?.bestTrade ?? 0;
  const worstClosedTrade = data.paperSummary?.worstTrade ?? 0;

  return {
    mode: data.dataSource === "paper_trading" ? "PAPER" as PortfolioMode : data.dataSource === "paper_trading_unavailable" ? "NOT_CONNECTED" as PortfolioMode : data.holdings.length > 0 ? "PAPER" as PortfolioMode : "WATCHLIST_ONLY" as PortfolioMode,
    totalValue,
    startingBalance,
    totalPnl,
    todaysPnl: totalUnrealized,
    totalUnrealized,
    totalRealized,
    openPositions,
    best,
    worst,
    winRate,
    averageRoi,
    exposureScore,
    cashAvailable: data.executionFunding?.availableCashUsd ?? data.paperAccount?.cashBalanceUsd ?? 0,
    capitalDeposits: data.executionFunding?.cumulativeDepositsUsd ?? 0,
    capitalDepositCount: data.executionFunding?.depositCount ?? 0,
    memeAllocation,
    highestConviction,
    completedTrades,
    bestClosedTrade,
    worstClosedTrade,
    performanceChart: data.performanceChart,
    trades: data.trades,
    positions,
    riskLevel: exposureScore > 80 ? "Extreme" : exposureScore > 60 ? "High" : exposureScore > 35 ? "Medium" : "Low"
  };
}
