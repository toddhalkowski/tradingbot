import type {
  AiDecision,
  ChartPoint,
  Coin,
  DashboardPayload,
  Notification,
  PortfolioHolding,
  Settings,
  Trade,
  Wallet
} from "./types";

const now = new Date("2026-07-11T15:30:00.000Z");
const isoDaysAgo = (days: number) => new Date(now.getTime() - days * 86400000).toISOString();

export const wallets: Wallet[] = [
  {
    id: "wallet-1",
    name: "Alpha Sniper",
    address: "9qN7xYp4M6vT8bR2sK1hL5cP3dF8mA6zQ2nV9xB1tC4e",
    winRate: 78,
    averageRoi: 142,
    totalTrades: 318,
    currentHoldings: 9,
    lastTradeAt: isoDaysAgo(0),
    status: "Hot",
    confidenceScore: 94,
    riskScore: 61,
    bestTrade: "+932% on WIF early rotation",
    worstTrade: "-42% on low-liquidity cat token",
    createdAt: isoDaysAgo(120),
    updatedAt: isoDaysAgo(0)
  },
  {
    id: "wallet-2",
    name: "Meme Rotation Desk",
    address: "7MraV9fQaZp1wB8hD4sE6tR2yN5kP9xC3mL1qS8uT6b",
    winRate: 64,
    averageRoi: 88,
    totalTrades: 512,
    currentHoldings: 14,
    lastTradeAt: isoDaysAgo(1),
    status: "Tracking",
    confidenceScore: 83,
    riskScore: 48,
    bestTrade: "+411% on BONK continuation",
    worstTrade: "-29% on liquidity pullback",
    createdAt: isoDaysAgo(180),
    updatedAt: isoDaysAgo(1)
  },
  {
    id: "wallet-3",
    name: "Whale Pulse",
    address: "4GxQ7sZ9mN2vB6tH8pL5cA1rD3fK9yE4wT7uP2jM6n",
    winRate: 59,
    averageRoi: 63,
    totalTrades: 145,
    currentHoldings: 6,
    lastTradeAt: isoDaysAgo(2),
    status: "Watchlist",
    confidenceScore: 72,
    riskScore: 69,
    bestTrade: "+238% on PEPE-SOL beta",
    worstTrade: "-51% on thin-volume mint",
    createdAt: isoDaysAgo(90),
    updatedAt: isoDaysAgo(2)
  },
  {
    id: "wallet-4",
    name: "Liquidity Scout",
    address: "8BqP6rY3tW9kL2cN5vX1mA7sD4fH6jE8uR3zT9pQ1b",
    winRate: 71,
    averageRoi: 96,
    totalTrades: 244,
    currentHoldings: 11,
    lastTradeAt: isoDaysAgo(0),
    status: "Hot",
    confidenceScore: 88,
    riskScore: 54,
    bestTrade: "+502% on liquidity migration",
    worstTrade: "-34% on holder concentration spike",
    createdAt: isoDaysAgo(150),
    updatedAt: isoDaysAgo(0)
  }
];

export const coins: Coin[] = [
  {
    id: "coin-1",
    name: "Turbo Toad",
    symbol: "TOAD",
    contractAddress: "Toad9Qx2B7mK4sV8nP1rL6tY3wF5cA9eZ2hM7uD4q",
    price: 0.00084,
    marketCap: 12600000,
    liquidity: 840000,
    volume24h: 3900000,
    change24h: 34.2,
    holderCount: null,
    holderCountSource: "unavailable",
    smartWalletCount: 23,
    riskLevel: "Medium",
    createdAt: isoDaysAgo(30),
    updatedAt: isoDaysAgo(0)
  },
  {
    id: "coin-2",
    name: "Moon Ferret",
    symbol: "FERRET",
    contractAddress: "FrrT4pL9sQ2vN7xM5dK8yB1hC6eZ3aR9uW4jP2m",
    price: 0.0021,
    marketCap: 21800000,
    liquidity: 1450000,
    volume24h: 5200000,
    change24h: 18.7,
    holderCount: null,
    holderCountSource: "unavailable",
    smartWalletCount: 31,
    riskLevel: "Medium",
    createdAt: isoDaysAgo(55),
    updatedAt: isoDaysAgo(0)
  },
  {
    id: "coin-3",
    name: "Laser Cat",
    symbol: "LCAT",
    contractAddress: "LCat6rD3xH9pQ1vB8mN5sY2wT7kL4cE6aZ9uF3j",
    price: 0.00019,
    marketCap: 4900000,
    liquidity: 310000,
    volume24h: 2100000,
    change24h: -11.4,
    holderCount: null,
    holderCountSource: "unavailable",
    smartWalletCount: 12,
    riskLevel: "High",
    createdAt: isoDaysAgo(12),
    updatedAt: isoDaysAgo(0)
  },
  {
    id: "coin-4",
    name: "Orbit Dog",
    symbol: "ODOG",
    contractAddress: "ODog1sV7mK9pQ3xN6cL2rB8tF5eA4zY1uH7wD",
    price: 0.0068,
    marketCap: 64400000,
    liquidity: 4200000,
    volume24h: 8700000,
    change24h: 7.8,
    holderCount: null,
    holderCountSource: "unavailable",
    smartWalletCount: 44,
    riskLevel: "Low",
    createdAt: isoDaysAgo(88),
    updatedAt: isoDaysAgo(0)
  }
];

export const trades: Trade[] = [
  { id: "trade-1", walletId: "wallet-1", coinId: "coin-1", type: "BUY", amount: 920000, price: 0.00061, valueUsd: 561.2, txHash: "mockTxAlpha001", executedAt: isoDaysAgo(0), createdAt: isoDaysAgo(0) },
  { id: "trade-2", walletId: "wallet-4", coinId: "coin-2", type: "BUY", amount: 340000, price: 0.0018, valueUsd: 612, txHash: "mockTxScout044", executedAt: isoDaysAgo(0), createdAt: isoDaysAgo(0) },
  { id: "trade-3", walletId: "wallet-2", coinId: "coin-4", type: "SELL", amount: 72000, price: 0.0069, valueUsd: 496.8, txHash: "mockTxDesk221", executedAt: isoDaysAgo(1), createdAt: isoDaysAgo(1) },
  { id: "trade-4", walletId: "wallet-3", coinId: "coin-3", type: "BUY", amount: 1100000, price: 0.00018, valueUsd: 198, txHash: "mockTxWhale908", executedAt: isoDaysAgo(2), createdAt: isoDaysAgo(2) },
  { id: "trade-5", walletId: "wallet-1", coinId: "coin-2", type: "SELL", amount: 160000, price: 0.0022, valueUsd: 352, txHash: "mockTxAlpha992", executedAt: isoDaysAgo(3), createdAt: isoDaysAgo(3) }
];

export const notifications: Notification[] = [
  { id: "note-1", type: "SMART_WALLET_BUY", title: "Alpha Sniper bought TOAD", message: "Mock alert: Alpha Sniper increased TOAD exposure after volume accelerated.", isRead: false, relatedWalletId: "wallet-1", relatedCoinId: "coin-1", createdAt: isoDaysAgo(0) },
  { id: "note-2", type: "AI_RECOMMENDATION", title: "AI mock recommendation: Watch FERRET", message: "Wallet clustering is improving, but holder concentration requires caution.", isRead: false, relatedCoinId: "coin-2", createdAt: isoDaysAgo(0) },
  { id: "note-3", type: "RISK_ALERT", title: "LCAT risk moved higher", message: "Liquidity is thin and 24h change turned negative in mock market data.", isRead: true, relatedCoinId: "coin-3", createdAt: isoDaysAgo(1) },
  { id: "note-4", type: "WHALE_TRANSACTION", title: "Whale Pulse rotated capital", message: "Mock whale wallet shifted from ODOG into a smaller cap watchlist token.", isRead: false, relatedWalletId: "wallet-3", createdAt: isoDaysAgo(2) },
  { id: "note-5", type: "SYSTEM", title: "Mock data mode is active", message: "Phase 1 uses simulated data only. No live APIs, wallets, keys, or trades are connected.", isRead: true, createdAt: isoDaysAgo(3) }
];

export const portfolio: PortfolioHolding[] = [
  { id: "holding-1", coinId: "coin-1", amount: 1400000, averageBuyPrice: 0.00052, currentPrice: 0.00084, realizedPnl: 440, unrealizedPnl: 448, createdAt: isoDaysAgo(20), updatedAt: isoDaysAgo(0) },
  { id: "holding-2", coinId: "coin-2", amount: 520000, averageBuyPrice: 0.0014, currentPrice: 0.0021, realizedPnl: 220, unrealizedPnl: 364, createdAt: isoDaysAgo(33), updatedAt: isoDaysAgo(0) },
  { id: "holding-3", coinId: "coin-4", amount: 92000, averageBuyPrice: 0.0049, currentPrice: 0.0068, realizedPnl: 760, unrealizedPnl: 174.8, createdAt: isoDaysAgo(44), updatedAt: isoDaysAgo(0) }
];

export const aiDecisions: AiDecision[] = [
  { id: "ai-1", coinId: "coin-1", walletId: "wallet-1", recommendation: "STRONG_BUY", confidenceScore: 92, liquidityScore: 86, walletActivityScore: 94, volumeScore: 91, holderGrowthScore: 83, riskLevel: "Medium", explanation: "Mock analysis: smart wallet accumulation, strong volume expansion, and acceptable liquidity support a high-conviction watch. This is not financial advice.", createdAt: isoDaysAgo(0) },
  { id: "ai-2", coinId: "coin-2", walletId: "wallet-4", recommendation: "BUY", confidenceScore: 84, liquidityScore: 89, walletActivityScore: 81, volumeScore: 78, holderGrowthScore: 76, riskLevel: "Medium", explanation: "Mock analysis: FERRET has consistent smart wallet entries and enough liquidity, but concentration should be monitored.", createdAt: isoDaysAgo(0) },
  { id: "ai-3", coinId: "coin-3", walletId: "wallet-3", recommendation: "WATCH", confidenceScore: 58, liquidityScore: 44, walletActivityScore: 62, volumeScore: 55, holderGrowthScore: 49, riskLevel: "High", explanation: "Mock analysis: LCAT needs more liquidity and healthier holder growth before it becomes actionable.", createdAt: isoDaysAgo(1) }
];

export const portfolioChart: ChartPoint[] = [
  { label: "Mon", value: 18400 },
  { label: "Tue", value: 19120 },
  { label: "Wed", value: 18840 },
  { label: "Thu", value: 20650 },
  { label: "Fri", value: 22480 },
  { label: "Sat", value: 23100 },
  { label: "Sun", value: 23960 }
];

export const coinChart: ChartPoint[] = [
  { label: "00:00", value: 0.00052 },
  { label: "04:00", value: 0.00061 },
  { label: "08:00", value: 0.00058 },
  { label: "12:00", value: 0.00073 },
  { label: "16:00", value: 0.00081 },
  { label: "20:00", value: 0.00084 }
];

export const settings: Settings = {
  id: "settings-1",
  userId: "personal-user",
  notificationsEnabled: true,
  riskLevel: "Medium",
  maxPositionSize: 500,
  autoTradingEnabled: false,
  paperTradingEnabled: true,
  theme: "Dark Terminal",
  createdAt: isoDaysAgo(14),
  updatedAt: isoDaysAgo(0)
};

export const dashboard: DashboardPayload = {
  portfolioValue: 23960,
  todaysPnl: 1284,
  walletsTracked: wallets.length,
  openPositions: portfolio.length,
  aiConfidenceScore: 87,
  portfolioChart,
  marketStatus: {
    sentiment: "Risk-on but selective",
    solPrice: 147.22,
    memeCoinVolume: 128400000,
    riskMode: "Medium"
  },
  recentAlerts: notifications.slice(0, 3),
  trendingCoins: coins,
  recentAiDecisions: aiDecisions,
  recentNotifications: notifications.slice(0, 4)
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
