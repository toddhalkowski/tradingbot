export function unrealizedPnl(input: { remainingTokenAmount: number; currentPriceUsd: number; averageEntryPriceUsd: number }) {
  const currentValueUsd = input.remainingTokenAmount * input.currentPriceUsd;
  const costBasisUsd = input.remainingTokenAmount * input.averageEntryPriceUsd;
  const pnlUsd = currentValueUsd - costBasisUsd;
  const pnlPercent = input.averageEntryPriceUsd > 0 ? (input.currentPriceUsd / input.averageEntryPriceUsd - 1) * 100 : 0;
  return { currentValueUsd, costBasisUsd, pnlUsd, pnlPercent };
}

export function realizedSellPnl(input: {
  soldTokenAmount: number;
  fillPriceUsd: number;
  averageEntryPriceUsd: number;
  feeUsd: number;
}) {
  const grossProceedsUsd = input.soldTokenAmount * input.fillPriceUsd;
  const netProceedsUsd = grossProceedsUsd - input.feeUsd;
  const costBasisSold = input.averageEntryPriceUsd * input.soldTokenAmount;
  const pnlUsd = netProceedsUsd - costBasisSold;
  const pnlPercent = costBasisSold > 0 ? (pnlUsd / costBasisSold) * 100 : 0;
  return { grossProceedsUsd, netProceedsUsd, costBasisSold, pnlUsd, pnlPercent };
}

export function cumulativeRealizedReturnPercent(input: {
  priorRealizedPnlUsd: number;
  newRealizedPnlUsd: number;
  initialPositionSizeUsd: number;
}) {
  if (!Number.isFinite(input.initialPositionSizeUsd) || input.initialPositionSizeUsd <= 0) return 0;
  return ((input.priorRealizedPnlUsd + input.newRealizedPnlUsd) / input.initialPositionSizeUsd) * 100;
}

export function percentChange(current: number, base: number) {
  if (!Number.isFinite(current) || !Number.isFinite(base) || base <= 0) return 0;
  return (current / base - 1) * 100;
}
