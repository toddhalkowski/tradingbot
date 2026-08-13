export type CashWeightedTrade = {
  positionId: string;
  openedAt: Date;
  closedAt: Date;
  initialPositionSizeUsd: number;
  realizedPnlUsd: number;
  executionCostUsd: number;
  fills?: Array<{
    at: Date;
    side: "BUY" | "SELL";
    fillSizeUsd: number;
    feeUsd: number;
    networkFeeUsd: number;
    routingFeeUsd: number;
  }>;
};

function maxConcurrent(rows: CashWeightedTrade[]) {
  const events = rows.flatMap((row) => [
    { at: row.openedAt.getTime(), delta: 1 },
    { at: row.closedAt.getTime(), delta: -1 }
  ]).sort((a, b) => a.at - b.at || a.delta - b.delta);
  let current = 0;
  let maximum = 0;
  for (const event of events) {
    current += event.delta;
    maximum = Math.max(maximum, current);
  }
  return maximum;
}

export function evaluateCashWeightedPortfolio(
  rows: CashWeightedTrade[],
  startingCashUsd = 250,
  limits: { maximumOpenPositions?: number; maximumExposureUsd?: number } = {}
) {
  const trades = [...rows].sort((a, b) => a.closedAt.getTime() - b.closedAt.getTime());
  const maximumOpenPositions = limits.maximumOpenPositions ?? 5;
  const maximumExposureUsd = limits.maximumExposureUsd ?? 100;
  const exactFillTrades = trades.filter((trade) => trade.fills?.length);
  let cash = startingCashUsd;
  let deployedCapital = 0;
  let equity = startingCashUsd;
  let peak = startingCashUsd;
  let maximumEquityDrawdownPercent = 0;
  const equityCurve = [{ at: trades[0]?.openedAt.toISOString() ?? null, equityUsd: startingCashUsd }];
  const skippedForInsufficientCash: string[] = [];
  const skippedForPositionLimit: string[] = [];
  const active = new Set<string>();
  const accepted = new Set<string>();
  const deployedByPosition = new Map<string, number>();
  const record = (at: Date) => {
    equity = cash + deployedCapital;
    peak = Math.max(peak, equity);
    const drawdown = peak > 0 ? (equity - peak) / peak * 100 : -100;
    maximumEquityDrawdownPercent = Math.min(maximumEquityDrawdownPercent, drawdown);
    equityCurve.push({ at: at.toISOString(), equityUsd: equity });
  };
  const events = trades.flatMap((trade) => {
    if (trade.fills?.length) return trade.fills.map((fill) => ({ ...fill, trade }));
    return [
      { at: trade.openedAt, side: "BUY" as const, fillSizeUsd: trade.initialPositionSizeUsd,
        feeUsd: 0, networkFeeUsd: 0, routingFeeUsd: 0, trade },
      { at: trade.closedAt, side: "SELL" as const,
        fillSizeUsd: trade.initialPositionSizeUsd + trade.realizedPnlUsd,
        feeUsd: 0, networkFeeUsd: 0, routingFeeUsd: 0, trade }
    ];
  }).sort((a, b) => a.at.getTime() - b.at.getTime() || (a.side === "SELL" ? -1 : 1));
  for (const event of events) {
    const costs = event.feeUsd + event.networkFeeUsd + event.routingFeeUsd;
    if (event.side === "BUY") {
      if (!accepted.has(event.trade.positionId)) {
        if (active.size >= maximumOpenPositions) {
          skippedForPositionLimit.push(event.trade.positionId);
          continue;
        }
        if (cash + 1e-9 < event.fillSizeUsd + costs || deployedCapital + event.fillSizeUsd > maximumExposureUsd) {
          skippedForInsufficientCash.push(event.trade.positionId);
          continue;
        }
        accepted.add(event.trade.positionId);
        active.add(event.trade.positionId);
      }
      if (!accepted.has(event.trade.positionId)) continue;
      cash -= event.fillSizeUsd + costs;
      deployedCapital += event.fillSizeUsd;
      deployedByPosition.set(event.trade.positionId,
        (deployedByPosition.get(event.trade.positionId) ?? 0) + event.fillSizeUsd);
    } else {
      if (!accepted.has(event.trade.positionId)) continue;
      cash += event.fillSizeUsd - costs;
      const isLastFill = !events.some((candidate) =>
        candidate.trade.positionId === event.trade.positionId &&
        candidate.at.getTime() > event.at.getTime()
      );
      const remainingCost = deployedByPosition.get(event.trade.positionId) ?? 0;
      const releasedCost = isLastFill ? remainingCost : Math.min(remainingCost, event.fillSizeUsd);
      deployedCapital = Math.max(0, deployedCapital - releasedCost);
      deployedByPosition.set(event.trade.positionId, Math.max(0, remainingCost - releasedCost));
      if (isLastFill) active.delete(event.trade.positionId);
    }
    record(event.at);
  }
  const acceptedTrades = trades.filter((trade) => accepted.has(trade.positionId));
  const totalPositionUsd = acceptedTrades.reduce((sum, row) => sum + row.initialPositionSizeUsd, 0);
  const totalExecutionCostUsd = acceptedTrades.reduce((sum, row) => sum + row.executionCostUsd, 0);
  return {
    startingCashUsd,
    endingCashUsd: cash,
    endingDeployedCapitalUsd: deployedCapital,
    endingEquityUsd: cash + deployedCapital,
    netProfitUsd: cash + deployedCapital - startingCashUsd,
    compoundedReturnPercent: startingCashUsd > 0 ? ((cash + deployedCapital) / startingCashUsd - 1) * 100 : 0,
    maximumEquityDrawdownPercent,
    totalPositionUsd,
    totalExecutionCostUsd,
    executionCostToCapitalPercent: startingCashUsd > 0 ? totalExecutionCostUsd / startingCashUsd * 100 : 0,
    capitalTurnover: startingCashUsd > 0 ? totalPositionUsd / startingCashUsd : 0,
    maximumConcurrentPositions: maxConcurrent(acceptedTrades),
    completedTrades: acceptedTrades.length,
    evaluatedTrades: trades.length,
    exactFillTradeCount: exactFillTrades.length,
    missedTradesCausedByInsufficientCash: skippedForInsufficientCash.length,
    missedTradesCausedByPositionLimit: skippedForPositionLimit.length,
    missedPositionIds: [...new Set([...skippedForInsufficientCash, ...skippedForPositionLimit])],
    limits: { maximumOpenPositions, maximumExposureUsd },
    equityCurve
  };
}
