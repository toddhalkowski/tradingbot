export const SELL_SIGNAL_RULE_VERSION = "HYBRID_MEME_MICRO_POSITION_EXIT_V1";

export type PaperPositionStatus =
  | "OPEN"
  | "PARTIALLY_CLOSED"
  | "CLOSED"
  | "STOPPED_OUT"
  | "TAKE_PROFIT_CLOSED"
  | "EMERGENCY_CLOSED"
  | "EXPIRED";
export type SellSignalAction = "HOLD" | "SELL_PARTIAL" | "SELL_FULL";

export type PaperPositionLike = {
  id: string;
  sourceWallet: string;
  tokenAddress: string;
  pairAddress: string;
  chainId: string;
  dexId?: string | null;
  entryTs: string | Date;
  entryPriceUsd: number;
  quantity: number;
  notionalUsd: number;
  status: PaperPositionStatus | string;
  tp1Hit: boolean;
  peakPriceUsd?: number | null;
  peakLiquidityUsd?: number | null;
  exitTs?: string | Date | null;
  exitPriceUsd?: number | null;
  realizedPnlUsd?: number | null;
  realizedReturnPct?: number | null;
  ruleVersion?: string;
};

export type PairMetricSnapshotLike = {
  id?: string;
  tokenAddress: string;
  pairAddress: string;
  chainId: string;
  priceUsd: number;
  liquidityUsd?: number | null;
  marketCap?: number | null;
  fdv?: number | null;
  volume5m: number;
  volume1h: number;
  volume24h: number;
  buys5m: number;
  sells5m: number;
  buys1h: number;
  sells1h: number;
  priceChange5m: number;
  priceChange1h: number;
  smartWalletBuys5m: number;
  smartWalletSells5m: number;
  observedAt?: string | Date;
};

export type WalletCohortState = {
  sellClusterCount15m: number;
  buyClusterCount15m: number;
};

export type SellSignalReason = {
  code: string;
  label: string;
  detail: string;
  severity: "info" | "warning" | "critical";
};

export type SellSignalPreview = {
  positionId: string;
  action: SellSignalAction;
  signalType: string;
  confidence: number;
  suggestedExitPct: number;
  currentReturnPct: number;
  timeInPositionMinutes: number;
  trailingStopPriceUsd: number | null;
  liquidityDropFromPeakPct: number | null;
  updatedPeaks: {
    peakPriceUsd: number;
    peakLiquidityUsd: number | null;
  };
  reason: SellSignalReason[];
  ruleVersion: string;
};

const DEFAULTS = {
  tp1ReturnPct: 60,
  hardStopPct: -12,
  trailingStopPct: 18,
  liquidityDropPct: 35,
  orderFlowReturnPct: 25,
  leaderSellClusterCount: 2,
  noMomentumMinutes: 120,
  noMomentumReturnPct: 20,
  maxHoldMinutes: 1440
};

function minutesBetween(start: string | Date, end: Date) {
  return Math.max(0, Math.floor((end.getTime() - new Date(start).getTime()) / 60_000));
}

function pctChange(current: number, base: number) {
  if (!Number.isFinite(current) || !Number.isFinite(base) || base <= 0) return 0;
  return ((current - base) / base) * 100;
}

function round(value: number, places = 4) {
  const multiplier = 10 ** places;
  return Math.round(value * multiplier) / multiplier;
}

function chooseSignal(candidates: SellSignalPreview[]): SellSignalPreview {
  const priority: Record<SellSignalAction, number> = {
    SELL_FULL: 3,
    SELL_PARTIAL: 2,
    HOLD: 1
  };

  return candidates.sort((a, b) => {
    const actionDelta = priority[b.action] - priority[a.action];
    if (actionDelta !== 0) return actionDelta;
    return b.confidence - a.confidence;
  })[0];
}

function basePreview(
  position: PaperPositionLike,
  snapshot: PairMetricSnapshotLike,
  cohort: WalletCohortState,
  now: Date
): Omit<SellSignalPreview, "action" | "signalType" | "confidence" | "suggestedExitPct" | "reason"> {
  const currentReturnPct = pctChange(snapshot.priceUsd, position.entryPriceUsd);
  const peakPriceUsd = Math.max(position.peakPriceUsd ?? position.entryPriceUsd, snapshot.priceUsd);
  const peakLiquidityUsd =
    snapshot.liquidityUsd === null || snapshot.liquidityUsd === undefined
      ? position.peakLiquidityUsd ?? null
      : Math.max(position.peakLiquidityUsd ?? snapshot.liquidityUsd, snapshot.liquidityUsd);
  const trailingStopPriceUsd =
    position.tp1Hit || position.status === "PARTIAL"
      ? round(peakPriceUsd * (1 - DEFAULTS.trailingStopPct / 100), 12)
      : null;
  const liquidityDropFromPeakPct =
    peakLiquidityUsd && snapshot.liquidityUsd !== null && snapshot.liquidityUsd !== undefined
      ? Math.max(0, pctChange(peakLiquidityUsd - (peakLiquidityUsd - snapshot.liquidityUsd), peakLiquidityUsd) * -1)
      : null;

  return {
    positionId: position.id,
    currentReturnPct: round(currentReturnPct),
    timeInPositionMinutes: minutesBetween(position.entryTs, now),
    trailingStopPriceUsd,
    liquidityDropFromPeakPct: liquidityDropFromPeakPct === null ? null : round(liquidityDropFromPeakPct),
    updatedPeaks: {
      peakPriceUsd,
      peakLiquidityUsd
    },
    ruleVersion: position.ruleVersion ?? SELL_SIGNAL_RULE_VERSION
  };
}

export function evaluateSellSignal(
  position: PaperPositionLike,
  snapshot: PairMetricSnapshotLike,
  cohort: WalletCohortState = { sellClusterCount15m: 0, buyClusterCount15m: 0 },
  now = new Date()
): SellSignalPreview {
  const base = basePreview(position, snapshot, cohort, now);
  const candidates: SellSignalPreview[] = [];

  const make = (
    action: SellSignalAction,
    signalType: string,
    confidence: number,
    suggestedExitPct: number,
    reason: SellSignalReason[]
  ): SellSignalPreview => ({
    ...base,
    action,
    signalType,
    confidence,
    suggestedExitPct,
    reason
  });

  if (base.currentReturnPct <= DEFAULTS.hardStopPct) {
    candidates.push(make("SELL_FULL", "HARD_STOP_LOSS", 0.94, 100, [
      {
        code: "hard_stop_loss",
        label: "Hard stop reached",
        detail: `Paper position is ${round(base.currentReturnPct, 2)}% from entry.`,
        severity: "critical"
      }
    ]));
  }

  if (base.timeInPositionMinutes >= DEFAULTS.maxHoldMinutes) {
    candidates.push(make("SELL_FULL", "MAX_HOLD_TIME", 0.84, 100, [
      {
        code: "max_hold_time",
        label: "24-hour paper hold limit reached",
        detail: "Meme coin paper positions should be re-evaluated after a full day.",
        severity: "warning"
      }
    ]));
  }

  if (base.liquidityDropFromPeakPct !== null && base.liquidityDropFromPeakPct >= DEFAULTS.liquidityDropPct) {
    candidates.push(make("SELL_FULL", "LIQUIDITY_DROP", 0.91, 100, [
      {
        code: "liquidity_drop",
        label: "Liquidity dropped sharply",
        detail: `Liquidity is down ${round(base.liquidityDropFromPeakPct, 2)}% from the observed peak.`,
        severity: "critical"
      }
    ]));
  }

  if (cohort.sellClusterCount15m >= DEFAULTS.leaderSellClusterCount) {
    candidates.push(make("SELL_FULL", "SMART_WALLET_SELL_CLUSTER", 0.88, 100, [
      {
        code: "smart_wallet_sell_cluster",
        label: "Tracked smart wallets are selling",
        detail: `${cohort.sellClusterCount15m} tracked wallets sold this token in the last 15 minutes.`,
        severity: "critical"
      }
    ]));
  }

  if (snapshot.sells5m >= snapshot.buys5m && base.currentReturnPct >= DEFAULTS.orderFlowReturnPct) {
    candidates.push(make("SELL_FULL", "ORDER_FLOW_ROLLOVER", 0.79, 100, [
      {
        code: "order_flow_rollover",
        label: "Short-term buy pressure is fading",
        detail: `${snapshot.sells5m} sells vs ${snapshot.buys5m} buys over 5 minutes while the paper trade is profitable.`,
        severity: "warning"
      }
    ]));
  }

  if (base.trailingStopPriceUsd !== null && snapshot.priceUsd <= base.trailingStopPriceUsd) {
    candidates.push(make("SELL_FULL", "TRAILING_STOP", 0.86, 100, [
      {
        code: "trailing_stop",
        label: "Trailing stop reached",
        detail: `Price moved below the simulated trailing stop at $${base.trailingStopPriceUsd}.`,
        severity: "critical"
      }
    ]));
  }

  if (
    base.timeInPositionMinutes >= DEFAULTS.noMomentumMinutes &&
    base.currentReturnPct < DEFAULTS.noMomentumReturnPct
  ) {
    candidates.push(make("SELL_FULL", "TIME_STOP_NO_MOMENTUM", 0.72, 100, [
      {
        code: "time_stop_no_momentum",
        label: "No momentum after two hours",
        detail: `Paper position is only ${round(base.currentReturnPct, 2)}% after ${base.timeInPositionMinutes} minutes.`,
        severity: "warning"
      }
    ]));
  }

  if (!position.tp1Hit && base.currentReturnPct >= DEFAULTS.tp1ReturnPct) {
    candidates.push(make("SELL_PARTIAL", "TAKE_PROFIT_1", 0.82, 50, [
      {
        code: "take_profit_1",
        label: "First take-profit level reached",
        detail: `Paper position is up ${round(base.currentReturnPct, 2)}%. Simulated trim can protect gains.`,
        severity: "info"
      }
    ]));
  }

  if (candidates.length === 0) {
    return make("HOLD", "NO_SELL_SIGNAL", 0.58, 0, [
      {
        code: "hold",
        label: "No exit trigger fired",
        detail: "Continue monitoring price, liquidity, order flow, and tracked wallet sell activity.",
        severity: "info"
      }
    ]);
  }

  return chooseSignal(candidates);
}
