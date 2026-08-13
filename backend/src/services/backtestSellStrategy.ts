import { backtestRunRepository } from "../db/repositories/backtestRunRepository.js";
import { pairMetricSnapshotRepository } from "../db/repositories/pairMetricSnapshotRepository.js";
import { paperPositionRepository } from "../db/repositories/paperPositionRepository.js";
import { simulatePaperSellFill } from "./paperTrading/paperFillSimulator.js";
import { getPaperTradingConfig } from "../config/paperTradingConfig.js";
import {
  evaluateSellSignal,
  SELL_SIGNAL_RULE_VERSION,
  type PairMetricSnapshotLike,
  type PaperPositionLike
} from "./sellSignalEngine.js";

function median(values: number[]) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function average(values: number[]) {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function drawdownPct(values: number[]) {
  let peak = Number.NEGATIVE_INFINITY;
  let maxDrawdown = 0;
  for (const value of values) {
    peak = Math.max(peak, value);
    if (peak > 0) {
      maxDrawdown = Math.min(maxDrawdown, ((value - peak) / peak) * 100);
    }
  }
  return Math.abs(maxDrawdown);
}

function minutesBetween(start: string | Date, end: string | Date) {
  return Math.max(0, Math.floor((new Date(end).getTime() - new Date(start).getTime()) / 60_000));
}

function realisticBacktestFill(position: PaperPositionLike, snapshot: PairMetricSnapshotLike, sellPercent: number) {
  return simulatePaperSellFill({
    chainId: snapshot.chainId,
    pairAddress: snapshot.pairAddress,
    tokenAddress: snapshot.tokenAddress,
    tokenName: "",
    tokenSymbol: "",
    priceUsd: snapshot.priceUsd,
    liquidityUsd: snapshot.liquidityUsd ?? null,
    liquidityBase: null,
    liquidityQuote: null,
    fdv: snapshot.fdv ?? null,
    marketCap: snapshot.marketCap ?? null,
    volume5m: snapshot.volume5m,
    volume1h: snapshot.volume1h,
    volume6h: 0,
    volume24h: snapshot.volume24h,
    buys5m: snapshot.buys5m,
    sells5m: snapshot.sells5m,
    buys1h: snapshot.buys1h,
    sells1h: snapshot.sells1h,
    buys24h: 0,
    sells24h: 0,
    priceChange5m: snapshot.priceChange5m,
    priceChange1h: snapshot.priceChange1h,
    priceChange6h: 0,
    priceChange24h: 0,
    boostAmount: 0,
    pairCreatedAt: null,
    observedAtMs: new Date(snapshot.observedAt ?? new Date()).getTime(),
    rawPayload: snapshot
  }, position.quantity * sellPercent / 100, getPaperTradingConfig(), {
    nowMs: new Date(snapshot.observedAt ?? new Date()).getTime(),
    seed: `${position.id}:${snapshot.observedAt}`,
    referenceLiquidityUsd: position.peakLiquidityUsd
  });
}

export type BacktestResult = {
  strategyVersion: string;
  positionCount: number;
  averageReturnPct: number | null;
  medianReturnPct: number | null;
  winRate: number | null;
  maxDrawdownPct: number | null;
  avgTimeToExitMinutes: number | null;
  avgSlippageBps: number | null;
  realizedPnlUsd: number;
  opportunityCostAvgPct: number | null;
  exits: Array<{
    positionId: string;
    tokenAddress: string;
    pairAddress: string;
    exitAction: string;
    exitSignalType: string;
    exitReturnPct: number;
    timeToExitMinutes: number;
    expectedSlippageBps: number;
    realizedPnlUsd: number;
    opportunityCostPct: number;
    exitAt: string;
  }>;
};

function replayPosition(position: PaperPositionLike, snapshots: PairMetricSnapshotLike[]) {
  for (let index = 0; index < snapshots.length; index += 1) {
    const snapshot = snapshots[index];
    const preview = evaluateSellSignal(
      position,
      snapshot,
      {
        buyClusterCount15m: snapshot.smartWalletBuys5m,
        sellClusterCount15m: snapshot.smartWalletSells5m
      },
      new Date(snapshot.observedAt ?? new Date())
    );
    if (preview.action !== "HOLD") {
      const fill = realisticBacktestFill(position, snapshot, preview.suggestedExitPct || 100);
      const exitReturnPct = position.entryPriceUsd > 0
        ? ((fill.fillPriceUsd - position.entryPriceUsd) / position.entryPriceUsd) * 100
        : 0;
      const laterSnapshots = snapshots.slice(index + 1);
      const bestLaterPrice = Math.max(fill.fillPriceUsd, ...laterSnapshots.map((item) => item.priceUsd));
      const bestLaterReturnPct = position.entryPriceUsd > 0
        ? ((bestLaterPrice - position.entryPriceUsd) / position.entryPriceUsd) * 100
        : exitReturnPct;
      return {
        positionId: position.id,
        tokenAddress: position.tokenAddress,
        pairAddress: position.pairAddress,
        exitAction: preview.action,
        exitSignalType: preview.signalType,
        exitReturnPct,
        timeToExitMinutes: minutesBetween(position.entryTs, snapshot.observedAt ?? new Date()),
        expectedSlippageBps: fill.slippageBps,
        realizedPnlUsd: (fill.fillPriceUsd - position.entryPriceUsd) * position.quantity,
        opportunityCostPct: Math.max(0, bestLaterReturnPct - exitReturnPct),
        exitAt: new Date(snapshot.observedAt ?? new Date()).toISOString()
      };
    }
  }

  const last = snapshots.at(-1);
  const exitReturnPct = last && position.entryPriceUsd > 0
    ? ((last.priceUsd - position.entryPriceUsd) / position.entryPriceUsd) * 100
    : 0;
  return {
    positionId: position.id,
    tokenAddress: position.tokenAddress,
    pairAddress: position.pairAddress,
    exitAction: "HOLD_TO_LAST_SNAPSHOT",
    exitSignalType: "NO_SELL_SIGNAL",
    exitReturnPct,
    timeToExitMinutes: minutesBetween(position.entryTs, last?.observedAt ?? new Date()),
    expectedSlippageBps: 0,
    realizedPnlUsd: last ? (last.priceUsd - position.entryPriceUsd) * position.quantity : 0,
    opportunityCostPct: 0,
    exitAt: new Date(last?.observedAt ?? new Date()).toISOString()
  };
}

export async function runSellStrategyBacktest(): Promise<BacktestResult> {
  const positions = await paperPositionRepository.listOpen(500);
  const exits = [];

  for (const position of positions) {
    const snapshots = await pairMetricSnapshotRepository.listForPosition(
      position.tokenAddress,
      position.pairAddress,
      1000
    );
    if (snapshots.length === 0) continue;
    exits.push(replayPosition(position, snapshots));
  }

  const returns = exits.map((exit) => exit.exitReturnPct);
  const holdTimes = exits.map((exit) => exit.timeToExitMinutes);
  const slippage = exits.map((exit) => exit.expectedSlippageBps);
  const pnl = exits.map((exit) => exit.realizedPnlUsd);
  const opportunityCosts = exits.map((exit) => exit.opportunityCostPct);
  const wins = returns.filter((value) => value > 0).length;

  return {
    strategyVersion: SELL_SIGNAL_RULE_VERSION,
    positionCount: exits.length,
    averageReturnPct: average(returns),
    medianReturnPct: median(returns),
    winRate: returns.length > 0 ? (wins / returns.length) * 100 : null,
    maxDrawdownPct: drawdownPct(returns),
    avgTimeToExitMinutes: average(holdTimes),
    avgSlippageBps: average(slippage),
    realizedPnlUsd: pnl.reduce((sum, value) => sum + value, 0),
    opportunityCostAvgPct: average(opportunityCosts),
    exits
  };
}

export const backtestSellStrategyService = {
  async createAndRun() {
    const run = await backtestRunRepository.createQueued(SELL_SIGNAL_RULE_VERSION);
    try {
      const result = await runSellStrategyBacktest();
      return backtestRunRepository.finish(run.id, {
        positionCount: result.positionCount,
        averageReturnPct: result.averageReturnPct,
        medianReturnPct: result.medianReturnPct,
        winRate: result.winRate,
        maxDrawdownPct: result.maxDrawdownPct,
        avgTimeToExitMinutes: result.avgTimeToExitMinutes,
        avgSlippageBps: result.avgSlippageBps,
        realizedPnlUsd: result.realizedPnlUsd,
        opportunityCostAvgPct: result.opportunityCostAvgPct,
        reportJson: result
      });
    } catch (error) {
      await backtestRunRepository.fail(run.id, error instanceof Error ? error.message : "Backtest failed.");
      throw error;
    }
  }
};
