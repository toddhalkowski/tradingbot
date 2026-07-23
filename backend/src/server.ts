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

const app = createApp();

app.listen(env.port, env.host, () => {
  console.log(`Trading API running on http://${env.host}:${env.port}`);
  startCoinIngestionJob();
  if (env.enableLiveAlertWorker) {
    startTokenDiscoveryWorker();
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
  startPaperMetricsWorker(env.paperMetricsIntervalMinutes);
  startStrategyLearningWorker(env.strategyLearningIntervalMinutes);
  startXNarrativeWorker();
  startCoinCleanupJob();
  startWalletTrackingWorker();
});
