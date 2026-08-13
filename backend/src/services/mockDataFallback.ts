const now = new Date("2026-07-11T15:30:00.000Z");
const isoDaysAgo = (days: number) => new Date(now.getTime() - days * 86400000).toISOString();

const wallets = [
  {
    id: "wallet-1",
    name: "Fallback Watch Wallet",
    address: "9qN7xYp4M6vT8bR2sK1hL5cP3dF8mA6zQ2nV9xB1tC4e",
    winRate: 0,
    averageRoi: 0,
    totalTrades: 0,
    currentHoldings: 0,
    lastTradeAt: isoDaysAgo(0),
    status: "Watchlist",
    confidenceScore: 0,
    riskScore: 0,
    bestTrade: "N/A",
    worstTrade: "N/A",
    createdAt: isoDaysAgo(1),
    updatedAt: isoDaysAgo(0)
  }
];

const coins = [
  {
    id: "fallback-coin",
    name: "Fallback Token",
    symbol: "N/A",
    contractAddress: "11111111111111111111111111111111",
    chainId: "solana",
    dexId: "N/A",
    pairAddress: "N/A",
    dexUrl: undefined,
    dataSource: "mock" as const,
    priceNative: undefined,
    boosts: 0,
    pairCreatedAt: isoDaysAgo(0),
    price: 0,
    marketCap: 0,
    liquidity: 0,
    volume24h: 0,
    change24h: 0,
    holderCount: null,
    holderCountSource: "unavailable" as const,
    smartWalletCount: 0,
    riskLevel: "High" as const,
    createdAt: isoDaysAgo(0),
    updatedAt: isoDaysAgo(0)
  }
];

const trades = [
  {
    id: "fallback-trade",
    walletId: "wallet-1",
    coinId: "fallback-coin",
    type: "BUY",
    amount: 0,
    price: 0,
    value: 0,
    roi: 0,
    executedAt: isoDaysAgo(0),
    createdAt: isoDaysAgo(0)
  }
];

const notifications = [
  {
    id: "fallback-note",
    type: "SYSTEM",
    title: "Fallback data mode",
    message: "Live records were unavailable for this request.",
    isRead: false,
    relatedWalletId: undefined,
    relatedCoinId: undefined,
    createdAt: isoDaysAgo(0)
  }
];

const portfolio = [
  {
    id: "fallback-holding",
    coinId: "fallback-coin",
    amount: 0,
    averageBuyPrice: 0,
    currentPrice: 0,
    realizedPnl: 0,
    unrealizedPnl: 0,
    createdAt: isoDaysAgo(0),
    updatedAt: isoDaysAgo(0)
  }
];

const aiDecisions = [
  {
    id: "fallback-ai",
    coinId: "fallback-coin",
    walletId: "wallet-1",
    recommendation: "WATCH",
    confidenceScore: 0,
    liquidityScore: 0,
    walletActivityScore: 0,
    volumeScore: 0,
    holderGrowthScore: 0,
    riskLevel: "High" as const,
    explanation: "Fallback only. Live AI analysis is not connected.",
    createdAt: isoDaysAgo(0)
  }
];

const portfolioChart = [
  { label: "Now", value: 0 }
];

const coinChart = [
  { label: "Now", value: 0 }
];

const settings = {
  id: "settings-1",
  userId: "personal-user",
  notificationsEnabled: true,
  riskLevel: "Medium" as const,
  maxPositionSize: 20,
  autoTradingEnabled: false,
  paperTradingEnabled: true,
  theme: "Dark Terminal" as const,
  createdAt: isoDaysAgo(1),
  updatedAt: isoDaysAgo(0)
};

const dashboard = {
  portfolioValue: 0,
  todaysPnl: 0,
  walletsTracked: 0,
  openPositions: 0,
  aiConfidenceScore: 0,
  portfolioChart,
  marketStatus: {
    sentiment: "Fallback mode",
    solPrice: 0,
    memeCoinVolume: 0,
    riskMode: "Medium" as const
  },
  recentAlerts: notifications,
  trendingCoins: coins,
  recentAiDecisions: aiDecisions,
  recentNotifications: notifications
};

export const mockData = {
  wallets,
  coins,
  trades,
  notifications,
  portfolio,
  aiDecisions,
  portfolioChart,
  coinChart,
  settings,
  dashboard
};
