import type { PairMetricSnapshotLike, SellSignalAction } from "./sellSignalEngine.js";

export type SimulatedFill = {
  action: SellSignalAction;
  fillPriceUsd: number;
  expectedSlippageBps: number;
  note: string;
};

function slippageBps(liquidityUsd?: number | null) {
  if (!liquidityUsd || liquidityUsd <= 0) return 300;
  if (liquidityUsd < 10_000) return 225;
  if (liquidityUsd < 25_000) return 150;
  if (liquidityUsd < 100_000) return 75;
  if (liquidityUsd < 500_000) return 35;
  return 20;
}

export function simulatePaperSellFill(snapshot: PairMetricSnapshotLike, action: SellSignalAction): SimulatedFill {
  if (action === "HOLD") {
    return {
      action,
      fillPriceUsd: snapshot.priceUsd,
      expectedSlippageBps: 0,
      note: "No simulated exit because the sell engine returned HOLD."
    };
  }

  const expectedSlippageBps = slippageBps(snapshot.liquidityUsd);
  const fillPriceUsd = snapshot.priceUsd * (1 - expectedSlippageBps / 10_000);

  return {
    action,
    fillPriceUsd,
    expectedSlippageBps,
    note: "Paper-only simulated fill. No real trade is executed."
  };
}
