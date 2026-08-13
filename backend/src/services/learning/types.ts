export type OutcomeLabel =
  | "WINNER_2X"
  | "WINNER_3X"
  | "WINNER_5X"
  | "MOONSHOT"
  | "SMALL_WIN"
  | "BREAKEVEN"
  | "SMALL_LOSS"
  | "STOP_LOSS"
  | "EMERGENCY_EXIT"
  | "LIQUIDITY_COLLAPSE"
  | "SMART_WALLET_DUMP"
  | "TIME_EXIT"
  | "FALSE_POSITIVE"
  | "MISSED_RUNNER"
  | "EXITED_TOO_EARLY"
  | "EXITED_TOO_LATE"
  | "UNKNOWN";

export type LearningWindowMetric = {
  windowName: string;
  tradeCount: number;
  winRate: number;
  hit2xRate: number;
  hit3xRate: number;
  hit5xRate: number;
  stopLossRate: number;
  emergencyExitRate: number;
  falsePositiveRate: number;
  averageReturnPercent: number;
  medianReturnPercent: number;
  averageMaxGainPercent: number;
  averageMaxDrawdownPercent: number;
  profitFactor: number;
  expectancyUsd: number;
  expectancyPercent: number;
  averageHoldMinutes: number;
  bestTradePercent: number;
  worstTradePercent: number;
};

export type FeatureSnapshot = {
  market: Record<string, unknown>;
  smartWallet: Record<string, unknown>;
  strategy: Record<string, unknown>;
  risk: Record<string, unknown>;
  all: Record<string, unknown>;
};

export type TradeOutcomeAnalysis = {
  paperPositionId: string;
  buySignalId: string | null;
  strategyConfigVersionId: string | null;
  tokenAddress: string;
  pairAddress: string;
  outcomeLabel: OutcomeLabel;
  finalReturnPercent: number;
  finalReturnMultiple: number;
  realizedPnlUsd: number;
  maxGainPercent: number;
  maxGainMultiple: number;
  maxDrawdownPercent: number;
  timeToMaxGainMinutes: number | null;
  timeTo2xMinutes: number | null;
  timeTo3xMinutes: number | null;
  timeTo5xMinutes: number | null;
  holdTimeMinutes: number;
  exitReason: string | null;
  didHit2x: boolean;
  didHit3x: boolean;
  didHit5x: boolean;
  didStopOut: boolean;
  didEmergencyExit: boolean;
  didSmartWalletDumpBeforeExit: boolean;
  didLiquidityCollapse: boolean;
  didVolumeDie: boolean;
  wasEntryOverextended: boolean;
  wasLiquidityTooLow: boolean;
  wasSmartWalletConfirmationUseful: boolean;
  wasMomentumUseful: boolean;
  wasExitGood: boolean;
  wasExitTooEarly: boolean;
  wasExitTooLate: boolean;
  tradeQualityScore: number;
  createdAt?: string;
};

export type StrategySuggestionDraft = {
  suggestionType: string;
  parameterName: string;
  currentValue: unknown;
  suggestedValue: unknown;
  reason: string;
  supportingData: Record<string, unknown>;
  affectedMetric: string;
  confidenceScore: number;
  sampleSize: number;
  expectedImpact: string;
  riskLevel: "low" | "medium" | "high";
};
