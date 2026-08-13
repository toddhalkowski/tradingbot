import type {
  AiDecision, ChartPoint, Coin, DashboardPayload, Notification, PortfolioHolding,
  Settings, Trade, Wallet, WalletCandidate, WalletTrackingStatusPayload
} from "@shared/types";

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
  executionFunding?: {
    availableCashUsd: number;
    cumulativeDepositsUsd: number;
    depositCount: number;
    latestDepositAt: string | null;
  };
  cohort?: {
    selected: "current" | "previous" | "all";
    strategyConfigVersionId: string | null;
    strategyVersion: number | null;
    strategyName: string;
    activatedAt: string | null;
    options: Array<{
      id: "current" | "previous" | "all";
      label: string;
      strategyConfigVersionId: string | null;
      strategyVersion: number | null;
    }>;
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
  candidatePool: () => getJson<{
    generatedAt: string;
    targets: Record<string, number>;
    composition: Record<string, number>;
    lanes: Array<{ lane: string; state: string; count: number }>;
    sources: Array<{ source: string; discovered: number; uniqueQualified: number; observations: number; unproductiveCycles: number | null; cooldownUntil: string | null }>;
    funnel: Array<Record<string, unknown>>;
    exits: Array<{ reason: string; count: number }>;
    matches: { xDetected?: number; xDexMatched?: number; walletDetected?: number; walletDexMatched?: number };
    v8: { marketCapBand?: number; liquidityRatioPassed?: number; ageEligible?: number; preferredAge?: number; fourSnapshotReady?: number; dedicatedLane?: number };
    pumpPortal: Array<Record<string, unknown>>;
  }>("/api/candidate-pool/dashboard", {
    generatedAt: new Date(0).toISOString(), targets: {}, composition: {}, lanes: [], sources: [], funnel: [], exits: [], matches: {}, v8: {}, pumpPortal: []
  }),
  dashboard: () => getJson<DashboardPayload>("/api/dashboard", {
    portfolioValue: 0,
    todaysPnl: 0,
    walletsTracked: 0,
    openPositions: 0,
    aiConfidenceScore: 0,
    portfolioChart: [],
    marketStatus: { sentiment: "Unavailable", solPrice: 0, memeCoinVolume: 0, riskMode: "High" },
    recentAlerts: [],
    trendingCoins: [],
    recentAiDecisions: [],
    recentNotifications: []
  }),
  wallets: () => getJson<Wallet[]>("/api/wallets", []),
  topWallets: () => getJson<Wallet[]>("/api/wallets/top", []),
  walletCandidates: () => getJson("/api/wallets/candidates", [] as WalletCandidate[]),
  walletTrackingStatus: () =>
    getJson<WalletTrackingStatusPayload>("/api/wallet-tracking/status", {
      rpc: { online: false, message: "Solana read RPC is not configured." },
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
      recommendedNextAction: "Start the backend and connect a Solana read provider to view wallet tracking status.",
      nextRankingRunMinutes: 60
    }),
  wallet: (id: string) =>
    getJson(`/api/wallets/${id}`, {
      wallet: null as Wallet | null,
      recentEvents: [],
      recentTransactions: [],
      currentHoldings: [],
      performanceChart: [],
      aiSummary: null,
      riskScore: null,
      trackingStatus: "Unavailable"
    }),
  coins: () => getJson<Coin[]>("/api/coins", []),
  coin: (id: string) =>
    getJson(`/api/coins/${id}`, {
      coin: null as Coin | null,
      recentBuys: [] as Trade[],
      recentSells: [] as Trade[],
      chart: [] as ChartPoint[],
      aiDecision: null as AiDecision | null,
      riskWarnings: ["Live token data is unavailable."]
    }),
  portfolio: (cohort: "current" | "previous" | "all" = "current") =>
    getJson<PortfolioApiPayload>(`/api/portfolio?cohort=${cohort}`, {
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
      },
      executionFunding: {
        availableCashUsd: 250,
        cumulativeDepositsUsd: 0,
        depositCount: 0,
        latestDepositAt: null
      },
      cohort: {
        selected: cohort,
        strategyConfigVersionId: null,
        strategyVersion: cohort === "current" ? 3 : cohort === "previous" ? 2 : null,
        strategyName: cohort === "current" ? "Current v3" : cohort === "previous" ? "Previous v2" : "All history",
        activatedAt: null,
        options: [
          { id: "current", label: "Current v3", strategyConfigVersionId: null, strategyVersion: 3 },
          { id: "previous", label: "Previous v2", strategyConfigVersionId: null, strategyVersion: 2 },
          { id: "all", label: "All history", strategyConfigVersionId: null, strategyVersion: null }
        ]
      }
    }),
  notifications: () => getJson<Notification[]>("/api/notifications", []),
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
  learningHealth: () =>
    getJson("/api/learning/health", {
      status: "DEGRADED",
      healthDimensions: { system: "DEGRADED", data: "LIMITED", model: "AWAITING_REPRODUCIBLE_COHORT", evidence: "INSUFFICIENT_PROMOTION_EVIDENCE" },
      activeStrategy: { id: "", version: 0, name: "Unavailable", hash: "", learnedOverridesApplied: false },
      cohort: { completedOutcomes: 0, outcomesSinceLastRun: 0, nextEvaluationAt: 5, lastSuccessfulRunAt: null as string | null },
      reproducibility: { resultPersisted: false, strategyHash: null as string | null, featureSchemaVersion: null as string | null, datasetHash: null as string | null, rollingModelWalkForward: null as Record<string, unknown> | null },
      completeness: { total: 0, actualParticipantsAvailable: 0, holderChangeAvailable: 0, volumeAccelerationAvailable: 0 },
      drift: { status: "INSUFFICIENT_DATA", sampleSize: 0, driftedFeatureCount: 0, features: [] as Array<{ feature: string; standardizedMeanShift: number; drifted: boolean }> },
      entryChallenger: {
        status: "COLLECTING", acceptedCompletedTrades: 0, requiredAcceptedTrades: 25,
        promotionAllowed: false, regimeGatePassed: false,
        funnel: { evaluated: 0, activeOpportunities: 0, rejected: 0, accepted: 0, purchased: 0, openPositions: 0, completed: 0, successfullyFinalized: 0, pendingFinalization: 0, rejectedByRule: [] as Array<{ rule: string; count: number }> },
        measuredRegimes: [] as Array<{ regime: string; comparableTrades: number; adequatelySampled: boolean }>
      },
      v5Challenger: {
        status: "SHADOW_TESTING", acceptedCompletedTrades: 0, requiredAcceptedTrades: 25,
        promotionAllowed: false, replayCoverageComplete: false,
        funnel: { evaluated: 0, completedOpportunities: 0, accepted: 0, acceptedCompleted: 0, rejected: 0, exitReplaysCompleted: 0 },
        selectionMetrics: { count: 0, expectancyPercent: 0, netProfitPercent: 0, executionCostPercent: 0, medianReturnPercent: 0, worstDrawdownPercent: 0, winRatePercent: 0 },
        compositePolicyMetrics: { count: 0, expectancyPercent: 0, netProfitPercent: 0, executionCostPercent: 0, medianReturnPercent: 0, worstDrawdownPercent: 0, winRatePercent: 0 },
        activePolicyMetrics: { count: 0, expectancyPercent: 0, netProfitPercent: 0, executionCostPercent: 0, medianReturnPercent: 0, worstDrawdownPercent: 0, winRatePercent: 0 },
        measuredRegimes: [] as Array<{ regime: string; metrics: { count: number; expectancyPercent: number } }>
      },
      exits: {
        strategiesEvaluated: 0, readyForReview: 0,
        replayIntegrity: null as null | { checkedPositions: number; validPositions: number; mismatchedPositions: number; maximumAllowedErrorPercent: number },
        prospectiveReplayIntegrity: null as null | { startsAt: string; checkedPositions: number; validPositions: number; mismatchedPositions: number; validPercent: number | null; targetPercent: number; targetMet: boolean },
        best: null as null | { strategyName: string; comparableTrades: number; meanImprovementPercent: number }
      },
      protections: { paperOnly: true, automaticPromotion: false, manualApprovalRequired: true, approvedConfigOnlyActivation: true },
      actionableIssues: [] as Array<{ code: string; severity: string; message: string }>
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
  learningShadowExits: () =>
    getJson("/api/learning/shadow-exits", [] as Array<{
      strategyName: string;
      status: "SHADOW_TESTING" | "READY_FOR_MANUAL_REVIEW";
      comparableTrades: number;
      triggeredTrades: number;
      activeAverageReturnPercent: number;
      shadowAverageReturnPercent: number;
      meanImprovementPercent: number;
      activeWinRate: number;
      shadowWinRate: number;
      pairedTStatistic: number;
      statisticallyBetter: boolean;
      promotionAllowed: boolean;
      automaticPromotionEnabled: false;
    }>),
  learningEntryRiskModels: () =>
    getJson("/api/learning/entry-risk-models", [] as Array<{
      id: string;
      modelName: string;
      role: "CHAMPION" | "CHALLENGER";
      status: string;
      trainingCount: number;
      calibrationCount: number;
      validationCount: number;
      validationMetrics: {
        brierScore?: number;
        logLoss?: number;
        auc?: number;
        count?: number;
      };
      explanation: {
        interpretable?: boolean;
        automaticPromotion?: boolean;
        globalImportance?: Array<{ feature: string; coefficient: number; direction: string }>;
      };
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
      database: { connected: false, provider: "postgresql" },
      telegram: { configured: false, enabled: false },
      liveAlertWorker: { enabled: false },
      solanaWalletTracking: {
        enabled: false,
        configured: false,
        provider: "unconfigured",
        rpc: { online: false, message: "Solana read RPC is not configured." },
        websocket: { configured: false, connected: false, activeSubscriptions: 0 },
        pollingFallback: { active: false, configuredIntervalMs: 15000, intervalMs: 900000 }
      }
    }),
  heliusHealth: () =>
    getJson("/api/system/helius-health", {
      configured: false,
      mode: "OBSERVATIONAL",
      lastSuccessfulRequestAt: null as string | null,
      usage: {
        externalRequests: 0, estimatedCredits: 0, providerReportedCredits: null as number | null,
        cacheHits: 0, budgetBlocked: 0, providerFailures: 0, errors: 0,
        openPositionRequests: 0, entryCandidateRequests: 0, qualifiedWalletRequests: 0,
        generalEnrichmentRequests: 0, methodUsage: {} as Record<string, { requests: number; estimatedCredits: number }>,
        budgetLimit: 0, estimatedMonthlyCreditsAtCurrentRate: 0, averageLatencyMs: null as number | null,
        latencyMaxMs: 0, reconciliationStatus: "PROVIDER_REPORTED_USAGE_UNAVAILABLE"
      },
      coverage24h: { observations: 0, participantObservations: 0, usableParticipantObservations: 0, ownershipObservations: 0, averageCoveragePercent: null as number | null, truncatedSamples: 0 },
      walletPolling: { activeWallets: 0, recentSuccessfulPolls: 0, healthyWallets: 0, lastWalletPollAt: null as string | null },
      validation: { validatedSignals: 0, matches: 0, mismatches: 0, accuracyPercent: null as number | null, targetSampleSize: 50, preferredSampleSize: 100 },
      predictiveValue: { matchedTrades: 0, averageNetReturnPercent: null as number | null, netProfitUsd: null as number | null, usableParticipantReturnPercent: null as number | null, usableOwnershipReturnPercent: null as number | null }
    }),
  aiDecisions: () => getJson<AiDecision[]>("/api/ai-decisions", []),
  settings: () => getJson<Settings | null>("/api/settings", null),
  market: () =>
    getJson("/api/market", {
      dataSource: "unavailable",
      tokenProfiles: [],
      boostedTokens: [],
      topBoostedTokens: [],
      trendingTokens: [] as Coin[],
      updatedAt: new Date().toISOString(),
      warning: "DEX Screener market data is unavailable."
    })
};
