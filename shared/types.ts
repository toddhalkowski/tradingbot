export type TradeType = "BUY" | "SELL";

export type NotificationType =
  | "SMART_WALLET_BUY"
  | "SMART_WALLET_SELL"
  | "AI_RECOMMENDATION"
  | "WHALE_TRANSACTION"
  | "PORTFOLIO_ALERT"
  | "RISK_ALERT"
  | "SYSTEM";

export type Recommendation = "STRONG_BUY" | "BUY" | "HOLD" | "WATCH" | "AVOID" | "SELL";

export type WalletStatus = "Tracking" | "Learning" | "Needs more data" | "Hot" | "Cooling" | "Dormant" | "Watchlist";
export type RiskLevel = "Low" | "Medium" | "High" | "Extreme";

export interface ChartPoint {
  label: string;
  value: number;
}

export interface Wallet {
  id: string;
  name: string;
  address: string;
  label?: string | null;
  isActive?: boolean;
  trackingStatus?: string;
  rank?: number | null;
  walletScore?: number;
  rankingLabel?: "ELITE" | "STRONG" | "GOOD" | "WATCHLIST" | "NEEDS_MORE_DATA" | "REJECTED" | string;
  isManuallyPinned?: boolean;
  isBlacklisted?: boolean;
  activeSubscription?: boolean;
  lastRankedAt?: string | null;
  lastPromotedAt?: string | null;
  lastDemotedAt?: string | null;
  dataQualityScore?: number;
  memeTradeCount?: number;
  profitableTradeCount?: number;
  losingTradeCount?: number;
  estimatedRealizedPnl?: number | null;
  estimatedUnrealizedPnl?: number | null;
  estimatedAverageRoi?: number | null;
  estimatedWinRate?: number | null;
  rugExposureRatio?: number | null;
  staleDays?: number | null;
  parserConfidenceAvg?: number | null;
  solBalance?: number | null;
  winRate: number;
  averageRoi: number;
  totalTrades: number;
  currentHoldings: number;
  lastTradeAt: string;
  lastSeenAt?: string | null;
  lastBackfilledAt?: string | null;
  status: WalletStatus;
  confidenceScore: number;
  riskScore: number;
  rejectionReason?: string | null;
  notes?: string | null;
  bestTrade: string;
  worstTrade: string;
  createdAt: string;
  updatedAt: string;
}

export interface Coin {
  id: string;
  name: string;
  symbol: string;
  contractAddress: string;
  chainId?: string;
  dexId?: string;
  pairAddress?: string;
  dexUrl?: string;
  dataSource?: "mock" | "dexscreener";
  priceNative?: string;
  boosts?: number;
  pairCreatedAt?: string;
  price: number;
  marketCap: number;
  liquidity: number;
  volume24h: number;
  change24h: number;
  holderCount: number | null;
  holderCountSource?: "verified" | "unavailable";
  smartWalletCount: number;
  riskLevel: RiskLevel;
  createdAt: string;
  updatedAt: string;
}

export interface Trade {
  id: string;
  walletId: string;
  coinId: string;
  type: TradeType;
  amount: number;
  price: number;
  valueUsd: number;
  txHash: string;
  executedAt: string;
  createdAt: string;
}

export interface Notification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  isRead: boolean;
  relatedWalletId?: string;
  relatedCoinId?: string;
  createdAt: string;
}

export interface PortfolioHolding {
  id: string;
  coinId: string;
  amount: number;
  averageBuyPrice: number;
  currentPrice: number;
  realizedPnl: number;
  unrealizedPnl: number;
  createdAt: string;
  updatedAt: string;
}

export interface AiDecision {
  id: string;
  coinId: string;
  walletId?: string;
  recommendation: Recommendation;
  confidenceScore: number;
  liquidityScore: number;
  walletActivityScore: number;
  volumeScore: number;
  holderGrowthScore: number;
  riskLevel: RiskLevel;
  explanation: string;
  createdAt: string;
}

export interface Settings {
  id: string;
  userId: string;
  notificationsEnabled: boolean;
  riskLevel: RiskLevel;
  maxPositionSize: number;
  autoTradingEnabled: boolean;
  paperTradingEnabled: boolean;
  theme: "Dark Terminal" | "Midnight Blue";
  createdAt: string;
  updatedAt: string;
}

export interface DashboardPayload {
  portfolioValue: number;
  todaysPnl: number;
  walletsTracked: number;
  openPositions: number;
  aiConfidenceScore: number;
  portfolioChart: ChartPoint[];
  marketStatus: {
    sentiment: string;
    solPrice: number;
    memeCoinVolume: number;
    riskMode: RiskLevel;
  };
  recentAlerts: Notification[];
  trendingCoins: Coin[];
  recentAiDecisions: AiDecision[];
  recentNotifications: Notification[];
}

export interface DexScreenerTokenProfile {
  url?: string;
  chainId: string;
  tokenAddress: string;
  icon?: string;
  header?: string;
  description?: string;
  links?: Array<{
    type?: string;
    label?: string;
    url: string;
  }>;
}

export interface DexScreenerBoostedToken {
  url?: string;
  chainId: string;
  tokenAddress: string;
  amount?: number;
  totalAmount?: number;
  icon?: string;
  header?: string;
  description?: string;
  links?: Array<{
    type?: string;
    label?: string;
    url: string;
  }>;
}

export interface DexScreenerPair {
  chainId: string;
  dexId: string;
  url: string;
  pairAddress: string;
  baseToken: {
    address: string;
    name: string;
    symbol: string;
  };
  quoteToken: {
    address: string;
    name: string;
    symbol: string;
  };
  priceNative?: string;
  priceUsd?: string;
  txns?: Record<string, { buys: number; sells: number }>;
  volume?: Record<string, number>;
  priceChange?: Record<string, number>;
  liquidity?: {
    usd?: number;
    base?: number;
    quote?: number;
  };
  fdv?: number;
  marketCap?: number;
  pairCreatedAt?: number;
  boosts?: {
    active?: number;
  };
}

export interface MarketDataPayload {
  dataSource: "dexscreener" | "mock";
  tokenProfiles: DexScreenerTokenProfile[];
  boostedTokens: DexScreenerBoostedToken[];
  topBoostedTokens: DexScreenerBoostedToken[];
  trendingTokens: Coin[];
  updatedAt: string;
  warning?: string;
}

export interface WalletCandidate {
  id: string;
  address: string;
  source: string;
  sourceTokenMint: string | null;
  sourcePairAddress: string | null;
  preliminaryScore: number;
  evaluationStatus: string;
  evaluationError: string | null;
  rejectionReason: string | null;
  evaluatedSignatureCount: number;
  memeTradeCount: number;
  parserConfidenceAvg: number | null;
  lastEvaluatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WalletTrackingStatusPayload {
  rpc: { configured?: boolean; online: boolean; rpcOnline?: boolean; websocketConfigured?: boolean; message?: string; latencyMs?: number; slot?: number };
  solanaTracker?: { configured: boolean; enabled: boolean; online: boolean; message?: string; latencyMs?: number };
  websocket: { configured: boolean; connected: boolean; activeSubscriptions: number };
  currentActiveWalletTarget: number;
  maxTrackedWallets: number;
  maxActiveWalletSubscriptions: number;
  discovery?: {
    version: string;
    enabled: boolean;
    maxPairs: number;
    signaturesPerPair: number;
    maxTransactionsPerRun: number;
    minCandidateScore: number;
  };
  activeTrackedWalletCount: number;
  qualifiedActiveWalletCount: number;
  learningActiveWalletCount: number;
  candidateCount: number;
  needsMoreDataWalletCount: number;
  candidateWalletCount: number;
  qualifiedCandidateCount: number;
  needsMoreDataCandidateCount: number;
  rejectedCandidateCount: number;
  pausedWalletCount: number;
  rejectedTrackedWalletCount: number;
  blacklistedWalletCount: number;
  activeSubscriptionCount: number;
  lastRankingRun: null | {
    id: string;
    startedAt: string;
    finishedAt: string | null;
    evaluatedWallets: number;
    qualifiedWallets: number;
    rejectedWallets: number;
    promotedWallets: number;
    demotedWallets: number;
    activeWalletCount: number;
    targetWalletCount: number;
    maxWalletCount: number;
    status: string;
  };
  lastRankingRunStatus: string | null;
  lastRankingRunRejectedReasons: Array<{ address: string; reason: string | null; createdAt: string }>;
  topRejectionReasons?: Array<{ reason: string; count: number }>;
  recommendedNextAction?: string;
  nextRankingRunMinutes: number;
}
