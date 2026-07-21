import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";

export type BuyRecommendation =
  | "BUY_NOW"
  | "STRONG_WATCH"
  | "WATCH"
  | "WAIT_FOR_CONFIRMATION"
  | "WEAK_WATCH"
  | "DO_NOT_BUY"
  | "REJECTED_RISK";

export type BuySetupType = "EARLY_MOMENTUM" | "SMART_WALLET_CONFIRMATION" | "PULLBACK_REENTRY" | "NONE";

export type BuySignalReason = {
  reasonType: string;
  severity: "info" | "warning" | "critical";
  message: string;
};

export type SmartWalletConfirmation = {
  buys15m: number;
  buys30m: number;
  buys2h: number;
  sells30m: number;
  sells2h: number;
  netFlowUsd: number;
  averageWalletScore: number | null;
  highestWalletScore: number | null;
  averageParserConfidence: number | null;
  solanaTrackerCandidateCount: number;
  solanaTrackerFirstBuyerCount: number;
  solanaTrackerTopTraderCount: number;
  solanaTrackerKnownWalletOverlap: number;
  solanaTrackerBestScoreHint: number | null;
  confirmationLevel: "none" | "weak" | "confirmed" | "strong";
};

export type BuyRiskState = {
  hasOpenPosition: boolean;
  openPositionCount: number;
  buysToday: number;
  recentSellCooldownActive: boolean;
  failedSignalCooldownActive: boolean;
  dailyLossUsd: number;
  portfolioExposureUsd: number;
  duplicateIdentityRisk: boolean;
  duplicateIdentityReason: string | null;
  duplicateIdentityCount: number;
  solanaTrackerRiskEnabled: boolean;
  solanaTrackerRiskScore: number | null;
  solanaTrackerRugged: boolean | null;
  solanaTrackerRiskReasons: string[];
  solanaTrackerHolderCount: number | null;
  solanaTrackerTopHolderPercent: number | null;
};

export type BuyScoreBreakdown = {
  marketCapScore: number;
  liquidityScore: number;
  volumeScore: number;
  transactionScore: number;
  momentumScore: number;
  pairAgeScore: number;
  smartWalletScore: number;
  dataQualityScore: number;
  riskPenalty: number;
  buyScore: number;
};

export type BuySellPlan = {
  plannedStopLossPercent: number;
  plannedTakeProfit1Percent: number;
  plannedTakeProfit1SizePercent: number;
  plannedTakeProfit2Percent: number;
  plannedTakeProfit2SizePercent: number;
  plannedTakeProfit3Percent: number;
  plannedTakeProfit3SizePercent: number;
  plannedMoonbagPercent: number;
};

export type BuySignalEvaluation = {
  pair: NormalizedDexPair;
  setupType: BuySetupType;
  recommendation: BuyRecommendation;
  buyScore: number;
  riskLevel: "medium" | "high" | "extreme";
  suggestedPositionUsd: number | null;
  rejectionReason: string | null;
  reasons: BuySignalReason[];
  smartWallet: SmartWalletConfirmation;
  risk: BuyRiskState;
  scoreBreakdown: BuyScoreBreakdown;
  sellPlan: BuySellPlan;
  pairAgeMinutes: number | null;
  signalType: "BUY_SIGNAL";
  status: "preview" | "stored" | "rejected";
};
