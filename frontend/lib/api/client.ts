import { mockData } from "@shared/mockData";
import type { ChartPoint, Coin, PortfolioHolding, Trade, WalletCandidate, WalletTrackingStatusPayload } from "@shared/types";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

type PortfolioApiPayload = {
  holdings: PortfolioHolding[];
  coins: Coin[];
  allocation: Array<{ label: string; value: number }>;
  performanceChart: ChartPoint[];
  trades: Trade[];
  openPositions: PortfolioHolding[];
  closedPositions: Trade[];
  dataSource: string;
  paperAccount: {
    startingBalanceUsd: number;
    cashBalanceUsd: number;
    openPositionValueUsd: number;
    realizedPnlUsd: number;
    unrealizedPnlUsd: number;
    totalEquityUsd: number;
  };
  paperSummary: {
    openPositionCount: number;
    closedPositionCount: number;
    winRate: number;
    averageReturn: number;
    bestTrade: number;
    worstTrade: number;
    totalPnlUsd: number;
  };
};

async function getJson<T>(path: string, fallback: T): Promise<T> {
  try {
    const response = await fetch(`${API_URL}${path}`, { cache: "no-store" });
    if (!response.ok) return fallback;
    return (await response.json()) as T;
  } catch {
    return fallback;
  }
}

export const api = {
  dashboard: () => getJson("/api/dashboard", mockData.dashboard),
  wallets: () => getJson("/api/wallets", mockData.wallets),
  topWallets: () => getJson("/api/wallets/top", mockData.wallets),
  walletCandidates: () => getJson("/api/wallets/candidates", [] as WalletCandidate[]),
  walletTrackingStatus: () =>
    getJson<WalletTrackingStatusPayload>("/api/wallet-tracking/status", {
      rpc: { online: false, message: "QuickNode RPC is not configured." },
      solanaTracker: { configured: false, enabled: false, online: false, message: "SolanaTracker status is unavailable until the backend is running." },
      websocket: { configured: false, connected: false, activeSubscriptions: 0 },
      currentActiveWalletTarget: 20,
      maxTrackedWallets: 50,
      maxActiveWalletSubscriptions: 20,
      discovery: {
        version: "trade_first_v2",
        enabled: false,
        maxPairs: 10,
        signaturesPerPair: 10,
        maxTransactionsPerRun: 75,
        minCandidateScore: 35
      },
      activeTrackedWalletCount: 0,
      qualifiedActiveWalletCount: 0,
      learningActiveWalletCount: 0,
      candidateCount: 0,
      needsMoreDataWalletCount: 0,
      candidateWalletCount: 0,
      qualifiedCandidateCount: 0,
      needsMoreDataCandidateCount: 0,
      rejectedCandidateCount: 0,
      pausedWalletCount: 0,
      rejectedTrackedWalletCount: 0,
      blacklistedWalletCount: 0,
      activeSubscriptionCount: 0,
      lastRankingRun: null,
      lastRankingRunStatus: null,
      lastRankingRunRejectedReasons: [],
      topRejectionReasons: [],
      recommendedNextAction: "Start the backend and connect QuickNode to view wallet tracking status.",
      nextRankingRunMinutes: 60
    }),
  wallet: (id: string) =>
    getJson(`/api/wallets/${id}`, {
      wallet: mockData.wallets.find((wallet) => wallet.id === id) ?? mockData.wallets[0],
      recentBuys: mockData.trades.filter((trade) => trade.walletId === id && trade.type === "BUY"),
      recentSells: mockData.trades.filter((trade) => trade.walletId === id && trade.type === "SELL"),
      currentHoldings: mockData.portfolio,
      performanceChart: mockData.portfolioChart,
      aiSummary: "Mock summary: wallet profile generated from simulated trading data only.",
      riskScore: mockData.wallets[0].riskScore,
      trackingStatus: mockData.wallets[0].status
    }),
  coins: () => getJson("/api/coins", mockData.coins),
  coin: (id: string) =>
    getJson(`/api/coins/${id}`, {
      coin: mockData.coins.find((coin) => coin.id === id) ?? mockData.coins[0],
      recentBuys: mockData.trades.filter((trade) => trade.coinId === id && trade.type === "BUY"),
      recentSells: mockData.trades.filter((trade) => trade.coinId === id && trade.type === "SELL"),
      chart: mockData.coinChart,
      aiDecision: mockData.aiDecisions.find((decision) => decision.coinId === id),
      riskWarnings: ["Mock data only", "No live wallet or trading integration is connected"]
    }),
  portfolio: () =>
    getJson<PortfolioApiPayload>("/api/portfolio", {
      holdings: [],
      coins: [],
      allocation: [],
      performanceChart: [
        { label: "Start", value: 250 },
        { label: "Unavailable", value: 250 }
      ],
      trades: [],
      openPositions: [],
      closedPositions: [],
      dataSource: "paper_trading_unavailable",
      paperAccount: {
        startingBalanceUsd: 250,
        cashBalanceUsd: 250,
        openPositionValueUsd: 0,
        realizedPnlUsd: 0,
        unrealizedPnlUsd: 0,
        totalEquityUsd: 250
      },
      paperSummary: {
        openPositionCount: 0,
        closedPositionCount: 0,
        winRate: 0,
        averageReturn: 0,
        bestTrade: 0,
        worstTrade: 0,
        totalPnlUsd: 0
      }
    }),
  notifications: () => getJson("/api/notifications", mockData.notifications),
  liveAlerts: () => getJson("/api/live/alerts", [] as Array<{
    id: string;
    alertType: string;
    signalScore: number;
    recommendation: string;
    status: string;
    errorMessage?: string | null;
    sentAt?: string | null;
    createdAt: string;
    token: { symbol: string; name: string; tokenAddress: string };
    pair: {
      pairAddress: string;
      priceUsd?: string | number | null;
      liquidityUsd?: string | number | null;
      marketCap?: string | number | null;
      volume5m?: string | number | null;
      volume1h?: string | number | null;
      priceChange5m?: string | number | null;
      priceChange1h?: string | number | null;
      dexScreenerUrl?: string | null;
    };
    metric?: {
      totalToTelegramMs: number;
      telegramMs: number;
      enrichmentMs: number;
      scoringMs: number;
      dbSaveMs: number;
    } | null;
  }>),
  notificationLatency: () =>
    getJson("/api/metrics/notification-latency", {
      averageTelegramSendLatency: 0,
      p50TotalTimeToTelegram: 0,
      p95TotalTimeToTelegram: 0,
      failureCount: 0,
      retryCount: 0,
      slowestRecentAlerts: [] as Array<{
        id: string;
        token: string;
        pairAddress: string;
        totalToTelegramMs: number;
        telegramMs: number;
        enrichmentMs: number;
        dbSaveMs: number;
        createdAt: string;
      }>
    }),
  sellSignals: () =>
    getJson("/api/sell-signals/open-positions", [] as Array<{
      position: {
        id: string;
        sourceWallet: string;
        tokenAddress: string;
        pairAddress: string;
        entryTs: string;
        entryPriceUsd: number;
        quantity: number;
        notionalUsd: number;
        status: string;
        tp1Hit: boolean;
      };
      snapshot: null | {
        priceUsd: number;
        liquidityUsd: number | null;
        marketCap: number | null;
        volume5m: number;
        volume1h: number;
        buys5m: number;
        sells5m: number;
        observedAt: string;
      };
      preview: null | {
        action: "HOLD" | "SELL_PARTIAL" | "SELL_FULL";
        signalType: string;
        confidence: number;
        suggestedExitPct: number;
        currentReturnPct: number;
        timeInPositionMinutes: number;
        reason: Array<{ label: string; detail: string; severity: string }>;
      };
      simulatedFill: null | {
        fillPriceUsd: number;
        expectedSlippageBps: number;
        note: string;
      };
      error?: string;
    }>),
  sellSignalTelemetry: () =>
    getJson("/api/telemetry/sell-signals", {
      openPositionCount: 0,
      totalSignals: 0,
      sellFullCount: 0,
      sellPartialCount: 0,
      holdCount: 0,
      averageConfidence: 0,
      lastSignalAt: null as string | null,
      latestBacktests: [] as Array<{
        id: string;
        strategyVersion: string;
        positionCount: number;
        averageReturnPct: number | null;
        medianReturnPct: number | null;
        winRate: number | null;
        maxDrawdownPct: number | null;
        status: string;
        createdAt: string;
        finishedAt: string | null;
      }>
    }),
  buySignals: () =>
    getJson("/api/buy-signals?limit=80", [] as Array<{
      id: string;
      tokenAddress: string;
      pairAddress: string;
      tokenName: string | null;
      tokenSymbol: string | null;
      dexScreenerUrl: string | null;
      recommendation: string;
      buyScore: number;
      riskLevel: string;
      setupType: string;
      suggestedPositionUsd: number | null;
      status: string;
      rejectionReason: string | null;
      priceUsd: number | null;
      marketCap: number | null;
      liquidityUsd: number | null;
      volume5m: number | null;
      volume1h: number | null;
      priceChange5m: number | null;
      priceChange1h: number | null;
      smartWalletBuys30m: number;
      smartWalletSells30m: number;
      smartWalletConfirmationLevel: string;
      createdAt: string;
    }>),
  buyStrategyStatus: () =>
    getJson("/api/buy-strategy/status", {
      enabled: false,
      realAutoBuyEnabled: false,
      paperBuyEnabled: true,
      lastRunTime: null as string | null,
      evaluatedTokenCount: 0,
      buyNowCount: 0,
      strongWatchCount: 0,
      rejectedCount: 0,
      currentConfig: {},
      activeRiskLimits: {
        maxOpenPositions: 5,
        maxBuysPerDay: 5,
        maxDailyLossUsd: 30,
        maxPortfolioMemeExposureUsd: 100,
        maxPositionUsd: 20
      }
    }),
  tradeDecisionDebugger: () =>
    getJson("/api/trade-decision-debugger?limit=80", {
      summary: {
        total: 0,
        paperEntered: 0,
        qualifiedNotEntered: 0,
        watching: 0,
        rejected: 0,
        notEvaluated: 0
      },
      config: {} as Record<string, unknown>,
      decisions: [] as Array<{
        id: string;
        type: "evaluated" | "not_evaluated";
        decisionStatus: string;
        enteredPaperTrade: boolean;
        token: {
          name: string | null;
          symbol: string | null;
          tokenAddress: string;
          pairAddress: string | null;
          dexScreenerUrl: string | null;
        };
        recommendation: string;
        setupType: string;
        buyScore: number | null;
        riskLevel: string;
        status: string;
        paperTradeStatus: string;
        rejectionReason: string | null;
        nextConditionToImprove: string;
        market: {
          priceUsd: number | null;
          marketCap: number | null;
          fdv: number | null;
          liquidityUsd: number | null;
          volume5m: number | null;
          volume1h: number | null;
          volume24h: number | null;
          buys5m: number | null;
          sells5m: number | null;
          buys1h: number | null;
          sells1h: number | null;
          priceChange5m: number | null;
          priceChange1h: number | null;
          pairAgeMinutes: number | null;
        };
        smartWalletConfirmation: {
          level: string;
          buys15m: number;
          buys30m: number;
          buys2h: number;
          sells30m: number;
          sells2h: number;
          netFlowUsd: number | null;
          averageWalletScore: number | null;
          highestWalletScore: number | null;
        };
        scoreBreakdown: Array<{ label: string; value: number; kind: string }>;
        failedFilters: Array<{
          reasonType: string;
          severity: string;
          message: string;
          target: string;
          current: Record<string, number | null>;
        }>;
        riskGates: Array<{ reasonType: string; severity: string; message: string }>;
        warnings: Array<{ reasonType: string; severity: string; message: string }>;
        passedFilters: Array<{ reasonType: string; severity: string; message: string }>;
        createdAt: string;
      }>
    }),
  paperTradingStatus: () =>
    getJson("/api/paper-trading/status", {
      enabled: false,
      realTradingEnabled: false,
      paperAutoBuyEnabled: false,
      paperAutoSellEnabled: false,
      openPositionsCount: 0,
      readiness: {
        completedTrades: 0,
        targetCompletedTrades: 100,
        progressPercent: 0,
        eligibleForRealTradingReview: false,
        message: "100 more completed paper trades required before real-trading review."
      },
      account: {
        account: {
          totalEquityUsd: 250,
          cashBalanceUsd: 250,
          openPositionValueUsd: 0,
          realizedPnlUsd: 0,
          unrealizedPnlUsd: 0
        },
        openPositionCount: 0,
        closedPositionCount: 0,
        winRate: 0,
        averageReturn: 0,
        bestTrade: 0,
        worstTrade: 0,
        totalPnlUsd: 0
      },
      safetyGuardStatus: { paperTradingEnabled: false, realTradingEnabled: false },
      currentConfig: {}
    }),
  paperTradingPositions: () =>
    getJson("/api/paper-trading/positions", {
      open: [] as Array<{
        id: string;
        tokenSymbol: string | null;
        tokenName: string | null;
        tokenAddress: string;
        dexScreenerUrl: string | null;
        status: string;
        entryPriceUsd: number;
        currentPriceUsd: number | null;
        initialPositionSizeUsd: number;
        remainingPositionSizeUsd: number;
        initialTokenAmount: number;
        remainingTokenAmount: number;
        unrealizedPnlUsd: number;
        unrealizedPnlPercent: number;
        maxGainPercent: number;
        maxDrawdownPercent: number;
        openedAt: string | null;
      }>,
      closed: [] as Array<{
        id: string;
        tokenSymbol: string | null;
        tokenName: string | null;
        tokenAddress: string;
        status: string;
        entryPriceUsd: number;
        currentPriceUsd: number | null;
        initialPositionSizeUsd: number;
        realizedPnlUsd: number;
        realizedPnlPercent: number;
        exitReason: string | null;
        closedAt: string | null;
      }>
    }),
  paperTradingEvents: () =>
    getJson("/api/paper-trading/events", [] as Array<{
      id: string;
      eventType: string;
      title: string;
      message: string;
      priceUsd: number | null;
      pnlUsd: number | null;
      pnlPercent: number | null;
      createdAt: string;
    }>),
  learningStatus: () =>
    getJson("/api/learning/status", {
      enabled: false,
      activeStrategyConfigVersion: null as null | { version: number; name: string; status: string },
      totalAnalyzedPaperTrades: 0,
      unanalyzedCompletedTrades: 0,
      lastLearningRun: null as null | { startedAt: string; finishedAt: string | null; status: string; analyzedTradeCount: number },
      pendingSuggestions: 0,
      shadowConfigsActive: false,
      manualApprovalRequired: true,
      paperOnly: true
    }),
  learningPerformance: () =>
    getJson("/api/learning/performance", [] as Array<{
      windowName: string;
      tradeCount: number;
      winRate: number;
      hit2xRate: number;
      hit3xRate: number;
      hit5xRate: number;
      stopLossRate: number;
      falsePositiveRate: number;
      averageReturnPercent: number;
      averageMaxDrawdownPercent: number;
      profitFactor: number;
      expectancyPercent: number;
      bestTradePercent: number;
      worstTradePercent: number;
      createdAt: string;
    }>),
  learningOutcomes: () =>
    getJson("/api/learning/trade-outcomes", [] as Array<{
      id: string;
      tokenAddress: string;
      pairAddress: string;
      outcomeLabel: string;
      finalReturnPercent: number;
      realizedPnlUsd: number;
      maxGainPercent: number;
      maxDrawdownPercent: number;
      holdTimeMinutes: number;
      exitReason: string | null;
      tradeQualityScore: number;
      createdAt: string;
    }>),
  learningFeaturePerformance: () =>
    getJson("/api/learning/feature-performance", [] as Array<{
      id: string;
      featureName: string;
      featureBucket: string;
      tradeCount: number;
      winRate: number;
      averageReturnPercent: number;
      stopLossRate: number;
      falsePositiveRate: number;
      contributionScore: number;
      confidenceScore: number;
    }>),
  learningWalletPerformance: () =>
    getJson("/api/learning/wallet-performance", [] as Array<{
      id: string;
      walletAddress: string;
      signalsContributed: number;
      paperTradesInfluenced: number;
      winRate: number;
      averageReturnPercent: number;
      falsePositiveCount: number;
      reliabilityScore: number;
      influenceScore: number;
    }>),
  learningSuggestions: () =>
    getJson("/api/learning/suggestions", [] as Array<{
      id: string;
      parameterName: string;
      currentValue: unknown;
      suggestedValue: unknown;
      reason: string;
      confidenceScore: number;
      sampleSize: number;
      expectedImpact: string | null;
      riskLevel: string;
      status: string;
      createdAt: string;
    }>),
  learningConfigs: () =>
    getJson("/api/learning/configs", [] as Array<{
      id: string;
      version: number;
      name: string;
      status: string;
      source: string;
      createdAt: string;
      activatedAt: string | null;
    }>),
  xNarrativeStatus: () =>
    getJson("/api/x-narratives/status", {
      configured: false,
      enabled: false,
      scanIntervalHours: 24,
      postsPerScan: 20,
      countsPerScan: 5,
      usage: {
        month: "",
        postReads: 0,
        countRequests: 0,
        scanCount: 0,
        estimatedCostUsd: 0,
        monthlyBudgetUsd: 4.75,
        remainingBudgetUsd: 4.75
      },
      latestScan: null as null | {
        id: string;
        status: string;
        postCount: number;
        narrativeCount: number;
        candidateCount: number;
        startedAt: string;
        finishedAt: string | null;
        notes: string | null;
      },
      narrativeCount: 0,
      measuredProfileCount: 0
    }),
  xNarratives: () =>
    getJson("/api/x-narratives", [] as Array<{
      id: string;
      displayName: string;
      category: string;
      mentionCount: number;
      uniqueAuthorCount: number;
      engagementCount: number;
      recentPostCount: number | null;
      score: number;
      cashtags: string[];
      tokenAddresses: string[];
      candidateDataJson: Array<{
        tokenAddress: string;
        symbol: string;
        name: string;
        dexScreenerUrl: string | null;
        marketCap: number | string | null;
        liquidityUsd: number | string | null;
        volume1h: number | string;
        pairAgeMinutes: number | null;
        scamFlags: string[];
        passedBasicChecks: boolean;
      }>;
      reasons: string[];
      scamFlags: string[];
      createdAt: string;
    }>),
  xProfiles: () =>
    getJson("/api/x-narratives/profiles", [] as Array<{
      id: string;
      authorId: string;
      observedPostCount: number;
      measuredCallCount: number;
      winningCallCount: number;
      losingCallCount: number;
      accuracyPercent: number | string;
      averageReturn24h: number | string;
      reputationScore: number;
      lastSeenAt: string;
    }>),
  liveStatus: () =>
    getJson("/api/live/status", {
      dexScreener: { websocket: { connected: false, pollingFallbackEnabled: true }, restHealthy: false },
      neon: { connected: false },
      telegram: { configured: false, enabled: false },
      liveAlertWorker: { enabled: false },
      quickNodeWalletTracking: {
        enabled: false,
        configured: false,
        currentActiveWalletTarget: 20,
        maxTrackedWallets: 50,
        maxActiveWalletSubscriptions: 20,
        activeTrackedWalletCount: 0,
        candidateCount: 0,
        candidateWalletCount: 0,
        qualifiedCandidateCount: 0,
        rejectedCandidateCount: 0,
        pausedWalletCount: 0,
        blacklistedWalletCount: 0,
        activeSubscriptionCount: 0,
        lastRankingRun: null as null | {
          id: string;
          startedAt: string;
          finishedAt: string | null;
          evaluatedWallets: number;
          promotedWallets: number;
          demotedWallets: number;
          activeWalletCount: number;
          status: string;
        },
        nextRankingRunMinutes: 60,
        rpc: { online: false, message: "QuickNode RPC is not configured." },
        websocket: { configured: false, connected: false, activeSubscriptions: 0 },
        pollingFallback: { active: false, intervalMs: 15000 }
      }
    }),
  aiDecisions: () => getJson("/api/ai-decisions", mockData.aiDecisions),
  settings: () => getJson("/api/settings", mockData.settings),
  market: () =>
    getJson("/api/market", {
      dataSource: "mock",
      tokenProfiles: [],
      boostedTokens: [],
      topBoostedTokens: [],
      trendingTokens: mockData.coins,
      updatedAt: new Date().toISOString(),
      warning: "DEX Screener market data unavailable; using mock fallback."
    })
};
