import { Router } from "express";
import { getCandidatePoolDashboard, getDashboard } from "../controllers/dashboardController.js";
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
  testSolanaWallet,
  unpinWallet,
  updateWallet
  ,getWalletEdgeExperiment
  ,approveWalletEdgePromotion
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
  getHeliusHealth,
  getHeliusValidationSample,
  recordHeliusValidation,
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
  getExecutionQuoteCalibration,
  getV5LiquidityCollapseResearch,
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
  getLearningHealth,
  getLearningStatus,
  getStrategyConfigs,
  getStrategySuggestionDetail,
  getStrategySuggestions,
  getTradeOutcomes,
  getWalletPerformance,
  rejectStrategySuggestion,
  rollbackStrategyConfig,
  runLearning,
  startSuggestionShadowTest,
  getShadowExitPerformance,
  getEntryRiskModels
} from "../controllers/learningController.js";
import { getTradeDecisionDebugger } from "../controllers/tradeDecisionDebuggerController.js";
import { getXEvidenceExperiment, getXNarratives, getXNarrativeStatus, getXProfiles } from "../controllers/xNarrativeController.js";
import { requireMutationAuth } from "../middleware/mutationAuth.js";
import { runtimeSafetyService } from "../services/runtimeSafetyService.js";

export const apiRouter = Router();
apiRouter.use(requireMutationAuth);
apiRouter.get("/system/runtime-safety", async (_req, res, next) => {
  try {
    res.json(await runtimeSafetyService.status());
  } catch (error) {
    next(error);
  }
});
apiRouter.get("/system/helius-health", getHeliusHealth);
apiRouter.get("/system/helius-validation-sample", getHeliusValidationSample);
apiRouter.post("/system/helius-validations", recordHeliusValidation);

apiRouter.get("/dashboard", getDashboard);
apiRouter.get("/candidate-pool/dashboard", getCandidatePoolDashboard);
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
apiRouter.get("/wallet-tracking/edge-experiment", getWalletEdgeExperiment);
apiRouter.post("/wallets/:id/approve-edge-promotion", approveWalletEdgePromotion);
apiRouter.post("/test/quicknode-wallet", testQuickNodeWallet);
apiRouter.post("/test/solana-wallet", testSolanaWallet);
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
apiRouter.get("/paper-trading/execution-calibration", getExecutionQuoteCalibration);
apiRouter.get("/paper-trading/v5-liquidity-collapse-research", getV5LiquidityCollapseResearch);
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
apiRouter.get("/learning/health", getLearningHealth);
apiRouter.get("/learning/performance", getLearningPerformance);
apiRouter.get("/learning/trade-outcomes", getTradeOutcomes);
apiRouter.get("/learning/feature-performance", getFeaturePerformance);
apiRouter.get("/learning/wallet-performance", getWalletPerformance);
apiRouter.get("/learning/suggestions", getStrategySuggestions);
apiRouter.get("/learning/shadow-exits", getShadowExitPerformance);
apiRouter.get("/learning/entry-risk-models", getEntryRiskModels);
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
apiRouter.get("/x-narratives/evidence-experiment", getXEvidenceExperiment);
apiRouter.get("/ai-decisions", getAiDecisions);
apiRouter.get("/settings", getSettings);
apiRouter.patch("/settings", updateSettings);
