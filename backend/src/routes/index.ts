import { Router } from "express";
import { getDashboard } from "../controllers/dashboardController.js";
import {
  addWallet,
  addCandidateWallet,
  backfillWallet,
  blacklistWallet,
  deactivateWallet,
  discoverSmartWallets,
  evaluateCandidateWallets,
  getCandidateWallets,
  getTopWallets,
  getWalletById,
  getWalletEvents,
  getWalletHoldings,
  getWalletRankings,
  getWallets,
  getWalletTrackingStatus,
  getWalletTransactions,
  pinWallet,
  rebalanceWallets,
  testQuickNodeWallet,
  unpinWallet,
  updateWallet
} from "../controllers/walletController.js";
import { getCoinById, getCoins } from "../controllers/coinController.js";
import { getPortfolio } from "../controllers/portfolioController.js";
import {
  getLiveAlerts,
  getLivePair,
  getLiveTokens,
  getNotificationLatencyMetrics,
  getNotifications,
  getLiveStatus,
  markNotificationRead,
  previewDexToken,
  sendDexAlert,
  sendTelegramTest
} from "../controllers/notificationController.js";
import { getAiDecisions } from "../controllers/aiDecisionController.js";
import { getSettings, updateSettings } from "../controllers/settingsController.js";
import { getMarketData, searchMarketPairs } from "../controllers/marketController.js";
import { getDatabaseHealth } from "../controllers/databaseHealthController.js";
import {
  getOpenPaperPositions,
  getSellSignalTelemetry,
  getSellStrategyBacktest,
  previewSellSignal,
  runSellStrategyBacktest
} from "../controllers/sellSignalController.js";
import {
  evaluateBuySignalToken,
  getBuySignalDetail,
  getBuySignals,
  getBuyStrategyStatus,
  runBuyStrategy,
  updateBuyStrategyConfig
} from "../controllers/buySignalController.js";
import {
  checkPaperPosition,
  closePaperPosition,
  getPaperEvents,
  getPaperOrders,
  getPaperPositionDetail,
  getPaperPositions,
  getPaperTradingAccount,
  getPaperTradingStatus,
  processPaperBuySignal,
  resetPaperTrading,
  sendPaperTestNotification
} from "../controllers/paperTradingController.js";
import {
  activateStrategyConfig,
  analyzePaperTrade,
  approveStrategySuggestion,
  getFeaturePerformance,
  getLearningPerformance,
  getLearningStatus,
  getStrategyConfigs,
  getStrategySuggestionDetail,
  getStrategySuggestions,
  getTradeOutcomes,
  getWalletPerformance,
  rejectStrategySuggestion,
  rollbackStrategyConfig,
  runLearning,
  startSuggestionShadowTest
} from "../controllers/learningController.js";
import { getTradeDecisionDebugger } from "../controllers/tradeDecisionDebuggerController.js";
import { getXNarratives, getXNarrativeStatus, getXProfiles } from "../controllers/xNarrativeController.js";

export const apiRouter = Router();

apiRouter.get("/dashboard", getDashboard);
apiRouter.get("/health/database", getDatabaseHealth);
apiRouter.get("/wallets", getWallets);
apiRouter.post("/wallets", addWallet);
apiRouter.get("/wallets/top", getTopWallets);
apiRouter.get("/wallets/candidates", getCandidateWallets);
apiRouter.post("/wallets/candidates", addCandidateWallet);
apiRouter.post("/wallets/candidates/evaluate", evaluateCandidateWallets);
apiRouter.get("/wallets/rankings", getWalletRankings);
apiRouter.post("/wallets/rebalance", rebalanceWallets);
apiRouter.post("/wallets/discover-smart", discoverSmartWallets);
apiRouter.get("/wallets/:id", getWalletById);
apiRouter.patch("/wallets/:id", updateWallet);
apiRouter.delete("/wallets/:id", deactivateWallet);
apiRouter.post("/wallets/:id/pin", pinWallet);
apiRouter.post("/wallets/:id/unpin", unpinWallet);
apiRouter.post("/wallets/:id/blacklist", blacklistWallet);
apiRouter.post("/wallets/:id/backfill", backfillWallet);
apiRouter.get("/wallets/:id/events", getWalletEvents);
apiRouter.get("/wallets/:id/transactions", getWalletTransactions);
apiRouter.get("/wallets/:id/holdings", getWalletHoldings);
apiRouter.get("/wallet-tracking/status", getWalletTrackingStatus);
apiRouter.post("/test/quicknode-wallet", testQuickNodeWallet);
apiRouter.get("/coins", getCoins);
apiRouter.get("/coins/:id", getCoinById);
apiRouter.get("/market", getMarketData);
apiRouter.get("/market/search", searchMarketPairs);
apiRouter.get("/portfolio", getPortfolio);
apiRouter.get("/notifications", getNotifications);
apiRouter.patch("/notifications/:id/read", markNotificationRead);
apiRouter.get("/live/tokens", getLiveTokens);
apiRouter.get("/live/alerts", getLiveAlerts);
apiRouter.get("/live/status", getLiveStatus);
apiRouter.get("/live/pairs/:pairAddress", getLivePair);
apiRouter.get("/live-alerts", getLiveAlerts);
apiRouter.get("/system/status", getLiveStatus);
apiRouter.get("/metrics/notification-latency", getNotificationLatencyMetrics);
apiRouter.post("/test/telegram", sendTelegramTest);
apiRouter.post("/test/dex-token", previewDexToken);
apiRouter.post("/test/send-alert", sendDexAlert);
apiRouter.post("/sell-signals/preview", previewSellSignal);
apiRouter.get("/sell-signals/open-positions", getOpenPaperPositions);
apiRouter.post("/backtests/sell-strategy/run", runSellStrategyBacktest);
apiRouter.get("/backtests/sell-strategy/:runId", getSellStrategyBacktest);
apiRouter.get("/telemetry/sell-signals", getSellSignalTelemetry);
apiRouter.get("/buy-signals", getBuySignals);
apiRouter.get("/buy-signals/:id", getBuySignalDetail);
apiRouter.post("/buy-signals/evaluate-token", evaluateBuySignalToken);
apiRouter.post("/buy-signals/run", runBuyStrategy);
apiRouter.get("/buy-strategy/status", getBuyStrategyStatus);
apiRouter.patch("/buy-strategy/config", updateBuyStrategyConfig);
apiRouter.get("/trade-decision-debugger", getTradeDecisionDebugger);
apiRouter.get("/paper-trading/status", getPaperTradingStatus);
apiRouter.get("/paper-trading/account", getPaperTradingAccount);
apiRouter.get("/paper-trading/orders", getPaperOrders);
apiRouter.get("/paper-trading/positions", getPaperPositions);
apiRouter.get("/paper-trading/positions/:id", getPaperPositionDetail);
apiRouter.get("/paper-trading/events", getPaperEvents);
apiRouter.post("/paper-trading/reset", resetPaperTrading);
apiRouter.post("/paper-trading/process-buy-signal/:buySignalId", processPaperBuySignal);
apiRouter.post("/paper-trading/positions/:id/check", checkPaperPosition);
apiRouter.post("/paper-trading/positions/:id/close", closePaperPosition);
apiRouter.post("/paper-trading/test-notification", sendPaperTestNotification);
apiRouter.get("/learning/status", getLearningStatus);
apiRouter.get("/learning/performance", getLearningPerformance);
apiRouter.get("/learning/trade-outcomes", getTradeOutcomes);
apiRouter.get("/learning/feature-performance", getFeaturePerformance);
apiRouter.get("/learning/wallet-performance", getWalletPerformance);
apiRouter.get("/learning/suggestions", getStrategySuggestions);
apiRouter.get("/learning/suggestions/:id", getStrategySuggestionDetail);
apiRouter.post("/learning/suggestions/:id/start-shadow-test", startSuggestionShadowTest);
apiRouter.post("/learning/suggestions/:id/approve", approveStrategySuggestion);
apiRouter.post("/learning/suggestions/:id/reject", rejectStrategySuggestion);
apiRouter.get("/learning/configs", getStrategyConfigs);
apiRouter.post("/learning/configs/:id/activate", activateStrategyConfig);
apiRouter.post("/learning/configs/:id/rollback", rollbackStrategyConfig);
apiRouter.post("/learning/run", runLearning);
apiRouter.post("/learning/analyze-trade/:paperPositionId", analyzePaperTrade);
apiRouter.get("/x-narratives/status", getXNarrativeStatus);
apiRouter.get("/x-narratives", getXNarratives);
apiRouter.get("/x-narratives/profiles", getXProfiles);
apiRouter.get("/ai-decisions", getAiDecisions);
apiRouter.get("/settings", getSettings);
apiRouter.patch("/settings", updateSettings);
