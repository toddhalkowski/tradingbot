import { Prisma } from "@prisma/client";
import type { ChartPoint, Coin, PortfolioHolding, Trade } from "../../../shared/types.js";
import { paperOrderRepository } from "../db/repositories/paperOrderRepository.js";
import { paperPositionRepository } from "../db/repositories/paperPositionRepository.js";
import { paperAccountService } from "./paperTrading/paperAccountService.js";
import { prisma } from "../db/client.js";
import { strategyConfigVersionRepository } from "../db/repositories/strategyConfigVersionRepository.js";

export type PortfolioCohort = "current" | "previous" | "all";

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
    holderCount: null,
    holderCountSource: "unavailable",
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

function buildEquityChart(
  account: Awaited<ReturnType<typeof paperAccountService.summary>>["account"],
  closedPositions: Awaited<ReturnType<typeof paperPositionRepository.listPaperTrading>>
): ChartPoint[] {
  const sorted = [...closedPositions]
    .filter((position) => position.closedAt)
    .sort((a, b) => new Date(a.closedAt ?? 0).getTime() - new Date(b.closedAt ?? 0).getTime());

  if (sorted.length === 0) {
    return [
      { label: "Start", value: account.startingBalanceUsd },
      { label: "Now", value: account.totalEquityUsd }
    ];
  }

  let value = account.startingBalanceUsd;
  const points: ChartPoint[] = [{ label: "Start", value }];
  for (const position of sorted.slice(-100)) {
    value += position.realizedPnlUsd;
    const closedAt = new Date(position.closedAt ?? position.updatedAt ?? new Date());
    points.push({
      label: closedAt.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }),
      value: Number(value.toFixed(2))
    });
  }

  // The final point includes current open-position mark-to-market value, while
  // every preceding point represents the equity immediately after a closed trade.
  points.push({ label: "Now", value: Number(account.totalEquityUsd.toFixed(2)) });
  return points;
}

export const portfolioService = {
  async getPortfolio(cohort: PortfolioCohort = "current") {
    const summary = await paperAccountService.summary();
    const [openPositions, closedPositions, orders] = await Promise.all([
      paperPositionRepository.listPaperTrading({ status: "open", limit: 500, paperAccountId: summary.account.id }),
      paperPositionRepository.listPaperTrading({ status: "closed", limit: 500, paperAccountId: summary.account.id }),
      paperOrderRepository.list(500)
    ]);
    const configs = await strategyConfigVersionRepository.list(50);
    const currentConfig = configs.find((config) => config.status === "ACTIVE") ?? null;
    const previousConfig = configs.find((config) =>
      (config.configJson as Record<string, unknown>).releaseKey === "recognized-setup-v2-2026-07-25"
    ) ?? null;
    const selectedConfig = cohort === "current"
      ? currentConfig
      : cohort === "previous"
        ? previousConfig
        : null;
    const allPositions = [...openPositions, ...closedPositions];
    const positionVersions = allPositions.length
      ? await prisma.$queryRaw<Array<{ paperPositionId: string; strategyConfigVersionId: string | null }>>`
          SELECT paper_position_id AS "paperPositionId",
            strategy_config_version_id AS "strategyConfigVersionId"
          FROM trade_feature_snapshots
          WHERE snapshot_type = 'ENTRY'
            AND paper_position_id IN (${Prisma.join(
              allPositions.map((position) => Prisma.sql`${position.id}::uuid`)
            )})
        `
      : [];
    const versionByPosition = new Map(positionVersions.map((row) => [
      row.paperPositionId,
      row.strategyConfigVersionId
    ]));
    const includesPosition = (position: (typeof allPositions)[number]) =>
      cohort === "all" || (
        selectedConfig !== null &&
        versionByPosition.get(position.id) === selectedConfig.id
      );
    const cohortOpenPositions = openPositions.filter(includesPosition);
    const cohortClosedPositions = closedPositions.filter(includesPosition);
    const cohortPositionIds = new Set(
      [...cohortOpenPositions, ...cohortClosedPositions].map((position) => position.id)
    );
    const cohortOrders = cohort === "all"
      ? orders
      : orders.filter((order) => order.positionId && cohortPositionIds.has(order.positionId));
    const holdings = cohortOpenPositions.map(paperHolding);
    const coins = [...cohortOpenPositions, ...cohortClosedPositions].map(paperCoin);
    const uniqueCoins = Array.from(new Map(coins.map((coin) => [coin.id, coin])).values());
    const trades = cohortOrders.filter((order) =>
      order.status === "FILLED" || order.status === "PARTIALLY_FILLED"
    ).map(paperTrade);
    const allocation = cohortOpenPositions.map((position) => ({
      label: position.tokenSymbol ?? "N/A",
      value: position.remainingPositionSizeUsd
    }));
    const cohortStartingBalance = 250;
    const cohortRealizedPnl = [...cohortOpenPositions, ...cohortClosedPositions]
      .reduce((sum, position) => sum + position.realizedPnlUsd, 0);
    const cohortUnrealizedPnl = cohortOpenPositions
      .reduce((sum, position) => sum + position.unrealizedPnlUsd, 0);
    const cohortOpenValue = cohortOpenPositions
      .reduce((sum, position) => sum + position.remainingPositionSizeUsd, 0);
    const cohortOpenCost = cohortOpenPositions.reduce(
      (sum, position) => sum + Math.max(0, position.remainingPositionSizeUsd - position.unrealizedPnlUsd),
      0
    );
    const cohortAccount = cohort === "all"
      ? summary.account
      : {
          ...summary.account,
          startingBalanceUsd: cohortStartingBalance,
          cashBalanceUsd: cohortStartingBalance + cohortRealizedPnl - cohortOpenCost,
          openPositionValueUsd: cohortOpenValue,
          realizedPnlUsd: cohortRealizedPnl,
          unrealizedPnlUsd: cohortUnrealizedPnl,
          totalEquityUsd: cohortStartingBalance + cohortRealizedPnl + cohortUnrealizedPnl
        };
    const completedReturns = cohortClosedPositions.map((position) => position.realizedPnlPercent);
    const winners = completedReturns.filter((value) => value > 0);

    return {
      holdings,
      coins: uniqueCoins,
      allocation,
      performanceChart: buildEquityChart(cohortAccount, cohortClosedPositions),
      trades,
      openPositions: holdings,
      closedPositions: trades.filter((trade) => trade.type === "SELL"),
      paperAccount: cohortAccount,
      executionFunding: {
        availableCashUsd: summary.account.cashBalanceUsd,
        cumulativeDepositsUsd: summary.funding.cumulativeDepositsUsd,
        depositCount: summary.funding.depositCount,
        latestDepositAt: summary.funding.latestDepositAt
      },
      paperSummary: {
        openPositionCount: cohortOpenPositions.length,
        closedPositionCount: cohortClosedPositions.length,
        winRate: completedReturns.length ? winners.length / completedReturns.length * 100 : 0,
        averageReturn: completedReturns.length
          ? completedReturns.reduce((sum, value) => sum + value, 0) / completedReturns.length
          : 0,
        bestTrade: completedReturns.length ? Math.max(...completedReturns) : 0,
        worstTrade: completedReturns.length ? Math.min(...completedReturns) : 0,
        totalPnlUsd: cohortRealizedPnl + cohortUnrealizedPnl
      },
      dataSource: "paper_trading",
      cohort: {
        selected: cohort,
        strategyConfigVersionId: selectedConfig?.id ?? null,
        strategyVersion: selectedConfig?.version ?? null,
        strategyName: selectedConfig?.name ?? "All history",
        activatedAt: selectedConfig?.activatedAt ?? null,
        options: [
          {
            id: "current",
            label: "Current v3",
            strategyConfigVersionId: currentConfig?.id ?? null,
            strategyVersion: currentConfig?.version ?? null
          },
          {
            id: "previous",
            label: "Previous v2",
            strategyConfigVersionId: previousConfig?.id ?? null,
            strategyVersion: previousConfig?.version ?? null
          },
          { id: "all", label: "All history", strategyConfigVersionId: null, strategyVersion: null }
        ]
      }
    };
  }
};
