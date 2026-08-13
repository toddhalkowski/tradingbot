import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { startCoinCleanupJob } from "./jobs/coinCleanupJob.js";
import { startCoinIngestionJob } from "./jobs/coinIngestionJob.js";
import { startTokenDiscoveryWorker } from "./workers/tokenDiscoveryWorker.js";
import { startWalletTrackingWorker } from "./workers/walletTrackingWorker.js";
import { startPairSnapshotIngestorWorker } from "./workers/pairSnapshotIngestorWorker.js";
import { startSellSignalEvaluatorWorker } from "./workers/sellSignalEvaluatorWorker.js";
import { startBuyStrategyWorker } from "./workers/buyStrategyWorker.js";
import { startPaperBuyWorker } from "./workers/paperBuyWorker.js";
import { startPaperPositionMonitorWorker } from "./workers/paperPositionMonitorWorker.js";
import { startPaperMetricsWorker } from "./workers/paperMetricsWorker.js";
import { startStrategyLearningWorker } from "./workers/strategyLearningWorker.js";
import { startXNarrativeWorker } from "./workers/xNarrativeWorker.js";
import { startOperationalDataRetentionJob } from "./jobs/operationalDataRetentionJob.js";
import { startNotificationOutboxWorker } from "./workers/notificationWorker.js";
import { startExecutionQuoteCalibrationWorker } from "./workers/executionQuoteCalibrationWorker.js";
import { startV5LiquidityCollapseResearchWorker } from "./workers/v5LiquidityCollapseResearchWorker.js";
import { startWalletEdgeExperimentWorker } from "./workers/walletEdgeExperimentWorker.js";
import { strategyConfigVersionService } from "./services/learning/strategyConfigVersionService.js";
import { entryStrategyChallengerService } from "./services/learning/entryStrategyChallengerService.js";
import { runtimeSafetyService } from "./services/runtimeSafetyService.js";
import { heliusHealthService } from "./services/heliusHealthService.js";
import { startPumpPortalDiscoveryWorker } from "./workers/pumpPortalDiscoveryWorker.js";

const app = createApp();
let workersStarted = false;

async function startWorkersWhenLeaseAvailable() {
  if (workersStarted) return;
  const ownsRuntime = await runtimeSafetyService.acquirePrimaryLease().catch(() => false);
  if (!ownsRuntime) {
    console.warn("Another runtime owns the database lease; retrying worker takeover in 20 seconds.");
    setTimeout(() => void startWorkersWhenLeaseAvailable(), 20_000);
    return;
  }
  workersStarted = true;
  let missedLeaseRenewals = 0;
  setInterval(() => {
    void runtimeSafetyService.renewPrimaryLease().then((renewed) => {
      missedLeaseRenewals = renewed ? 0 : missedLeaseRenewals + 1;
      if (missedLeaseRenewals >= 2) {
        console.error("Primary worker lease was lost; exiting to prevent duplicate trading workers.");
        process.exit(1);
      }
    }).catch(() => {
      missedLeaseRenewals += 1;
      if (missedLeaseRenewals >= 2) process.exit(1);
    });
  }, 20_000);
  runtimeSafetyService.startAlarmMonitor();
  heliusHealthService.startDailyReconciliation();
  try {
    const release = await strategyConfigVersionService.ensureCurrentRelease();
    const challenger = await entryStrategyChallengerService.ensureShadowConfig();
    console.log(`Active paper strategy: v${release.version} ${release.name}`);
    console.log(`Paper-only entry challenger: v${challenger.version} ${challenger.name} (${challenger.status})`);
  } catch (error) {
    console.error("Trading workers were not started because the strategy release could not be activated.", error);
    return;
  }
  startCoinIngestionJob();
  if (env.enableLiveAlertWorker) {
    startTokenDiscoveryWorker();
    startPumpPortalDiscoveryWorker();
  } else {
    console.log("Live Telegram alert worker is disabled. Set ENABLE_LIVE_ALERT_WORKER=true to enable automatic alerts.");
  }
  if (env.enablePairSnapshotWorker) {
    startPairSnapshotIngestorWorker(env.pairSnapshotIntervalMs);
  } else {
    console.log("Paper pair snapshot worker is disabled. Set ENABLE_PAIR_SNAPSHOT_WORKER=true to track open paper positions.");
  }
  if (env.enableSellSignalWorker) {
    startSellSignalEvaluatorWorker(env.sellSignalEvaluationIntervalMs);
  } else {
    console.log("Paper sell-signal worker is disabled. Set ENABLE_SELL_SIGNAL_WORKER=true to persist paper sell signals.");
  }
  if (env.enableBuyStrategyWorker) {
    startBuyStrategyWorker(env.buyStrategyIntervalSeconds);
  } else {
    console.log("Buy strategy worker is disabled. Set ENABLE_BUY_STRATEGY_WORKER=true to evaluate candidates automatically.");
  }
  startPaperBuyWorker(Math.min(env.paperPositionMonitorIntervalSeconds, 10));
  startPaperPositionMonitorWorker(env.paperPositionMonitorIntervalSeconds);
  startNotificationOutboxWorker();
  startExecutionQuoteCalibrationWorker();
  startV5LiquidityCollapseResearchWorker();
  startWalletEdgeExperimentWorker();
  startPaperMetricsWorker(env.paperMetricsIntervalMinutes);
  startStrategyLearningWorker(env.strategyLearningIntervalMinutes);
  startXNarrativeWorker();
  startCoinCleanupJob();
  startOperationalDataRetentionJob();
  startWalletTrackingWorker();
}

app.listen(env.port, env.host, () => {
  console.log(`Trading API running on http://${env.host}:${env.port}`);
  if (env.pauseTradingRuntime) {
    console.log("Trading runtime is paused. No workers, trades, database polling, or scheduled jobs will run.");
    return;
  }
  void startWorkersWhenLeaseAvailable();
});
