import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";
import type { MarketIntelligence } from "./marketIntelligenceService.js";
import type { NarrativeConfirmation } from "./narrativeConfirmationService.js";

export type BuyRecommendation =
  | "BUY_NOW"
  | "STRONG_WATCH"
  | "WATCH"
  | "WAIT_FOR_CONFIRMATION"
  | "WEAK_WATCH"
  | "DO_NOT_BUY"
  | "REJECTED_RISK";

export type BuySetupType =
  | "EARLY_MOMENTUM"
  | "SMART_WALLET_CONFIRMATION"
  | "PULLBACK_REENTRY"
  | "MARKET_BREAKOUT"
  | "STABILIZED_RECOVERY"
  | "NONE";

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
  shadowBuys30m: number;
  shadowSells30m: number;
  shadowNetFlowUsd: number;
  shadowWalletCount: number;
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
  rebuyBlockReason: "LIQUIDITY_COLLAPSE_PAIR" | "TWO_LOSSES_24H" | "STOP_LOSS_6H" | "RECENT_SELL" | null;
  recentLossCount24h: number;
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
  creatorAddress: string | null;
  creatorHoldingPercent: number | null;
  creatorRisk: "HIGH" | "ELEVATED" | "LOW" | "UNKNOWN";
  connectedWalletCount: number | null;
  connectedWalletPercent: number | null;
  connectedWalletRisk: "HIGH" | "ELEVATED" | "LOW" | "UNKNOWN";
  observationalOwnershipRisk?: {
    source: "helius_record_only";
    topHolderPercent: number | null;
    creatorAddress: string | null;
    creatorHoldingPercent: number | null;
    creatorRisk: "HIGH" | "ELEVATED" | "LOW" | "UNKNOWN";
    connectedWalletCount: number | null;
    connectedWalletPercent: number | null;
    connectedWalletRisk: "HIGH" | "ELEVATED" | "LOW" | "UNKNOWN";
    top10Percent: number | null;
    creatorMethod: string;
    creatorConfidence: string;
    commonFunderClusters: number;
    liquiditySupplierAddress: string | null;
    liquiditySupplierConfidence: string;
    lpTokenOwnership: unknown;
    lpLockStatus: string | null;
    lpBurnStatus: string | null;
    singleAddressCanRemoveLiquidity: boolean | null;
    poolMigrationAuthority: string | null;
    creatorHoldingChangePercent: number | null;
    creatorSellingObserved: boolean | null;
    signalConfidence: string;
    strategyInfluenceAllowed: boolean;
    validationSampleSize: number;
    validationAccuracyPercent: number | null;
    validationStatus: "VALIDATED" | "INSUFFICIENT_SAMPLE" | "ACCURACY_TOO_LOW" | "RECORD_ONLY";
    missingReasons: string[];
    risks: string[];
  } | null;
};

export type BuyScoreBreakdown = {
  marketCapScore: number;
  liquidityScore: number;
  volumeScore: number;
  transactionScore: number;
  momentumScore: number;
  pairAgeScore: number;
  smartWalletScore: number;
  narrativeScore: number;
  dataQualityScore: number;
  marketIntelligenceScore: number;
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
  narrative: NarrativeConfirmation;
  risk: BuyRiskState;
  scoreBreakdown: BuyScoreBreakdown;
  marketIntelligence: MarketIntelligence;
  sellPlan: BuySellPlan;
  pairAgeMinutes: number | null;
  signalType: "BUY_SIGNAL";
  status: "preview" | "stored" | "rejected";
  runtimeConfig: {
    strategyConfigVersionId: string;
    strategyVersion: number;
    strategyName: string;
    strategySource: string;
    strategyHash: string;
    learnedOverridesApplied: boolean;
    buyStrategy: Record<string, unknown>;
    paperTrading: Record<string, unknown>;
    hardSafetyLimits: Record<string, number | boolean>;
  };
};
