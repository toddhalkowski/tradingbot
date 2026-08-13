import { env } from "../config/env.js";
import { solanaReadClient } from "../integrations/solanaRead/solanaReadClient.js";
import { solanaReadWebSocketManager } from "../integrations/solanaRead/solanaReadWebSocket.js";
import { trackedWalletRepository } from "../db/repositories/trackedWalletRepository.js";
import { walletTrackingService } from "../services/walletTrackingService.js";
import { walletRebalanceService } from "../services/walletRebalanceService.js";
import { walletSubscriptionOrchestrator } from "../services/walletSubscriptionOrchestrator.js";
import { logger } from "../utils/logger.js";
import { runtimeSafetyService } from "../services/runtimeSafetyService.js";
import { smartWalletDiscoveryService } from "../services/smartWalletDiscoveryService.js";
import { smartWalletDiscoveryV2Service } from "../services/smartWalletDiscoveryV2Service.js";
import { walletPollAttemptRepository } from "../db/repositories/walletPollAttemptRepository.js";
import { resolveWalletPollCursor } from "../services/walletPollPaginationService.js";

let interval: NodeJS.Timeout | undefined;
let rankingInterval: NodeJS.Timeout | undefined;
let discoveryInterval: NodeJS.Timeout | undefined;
let walletCycleRunning = false;
let walletPollRunning = false;
// Polling every 15 seconds across 20 wallets would consume a 2,000-request
// daily RPC allowance in minutes. WebSockets remain the real-time path; this
// slower poll is reconciliation for missed events and reconnects.
const MIN_WALLET_RECONCILIATION_INTERVAL_MS = 30_000;

function reconciliationIntervalMs() {
  return MIN_WALLET_RECONCILIATION_INTERVAL_MS;
}

function intervalForWallet(status: string) {
  if (status === "QUALIFIED_ACTIVE" || status === "MANUAL_PINNED") return 60_000;
  if (status === "QUALIFIED_SHADOW") return 2 * 60_000;
  return 15 * 60_000;
}

function walletIsDue(wallet: Awaited<ReturnType<typeof trackedWalletRepository.active>>[number]) {
  const last = wallet.lastSuccessfulPollAt ?? wallet.lastPollFailedAt;
  return !last || Date.now() - last.getTime() >= intervalForWallet(wallet.trackingStatus);
}

function isHeliusRequestFailure(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return /helius|rpc|http|fetch|timeout|timed out|aborted|429|provider/i.test(message);
}

async function pollActiveWallets(force = false) {
  if (!solanaReadClient.isConfigured()) return;
  if (walletPollRunning) return;
  walletPollRunning = true;
  await runtimeSafetyService.heartbeat("wallet-tracking", "RUNNING").catch(() => undefined);
  try {
    const wallets = (await trackedWalletRepository.active()).filter((wallet)=>force || walletIsDue(wallet));
    let signaturesProcessed = 0;
    let truncatedWallets = 0;
    for (const wallet of wallets) {
      const attempt = await walletPollAttemptRepository.start({
        walletId: wallet.id,
        walletAddress: wallet.address,
        provider: solanaReadClient.providerName()
      });
      const signatures = [] as Awaited<ReturnType<typeof solanaReadClient.getSignaturesForAddress>>;
      let before = wallet.pollContinuationBeforeSignature ?? undefined;
      const pendingNewestSignature = wallet.pollPendingNewestSignature ?? undefined;
      let pollFailed = false;
      let processingFailed = false;
      let heliusRequestFailed = false;
      let transactionsParsed = 0;
      let verifiedSwaps = 0;
      let lastProcessedSignature: string | null = wallet.lastSignature;
      let lastError: string | null = null;
      const parserConfidences: number[] = [];
      let pagesFetched = 0;
      let paginationTruncated = false;
      for (let page = 0; page < env.walletPollMaxPagesPerCycle; page += 1) {
        const rows = await solanaReadClient.getSignaturesForAddress(wallet.address, {
          limit: env.walletPollSignaturePageSize,
          before,
          until: wallet.lastSignature ?? undefined,
          priority: "QUALIFIED_WALLET"
        }).catch((error) => {
          logger.warn("Wallet polling failed", { wallet: wallet.address, error: error instanceof Error ? error.message : "Unknown error" });
          pollFailed = true;
          heliusRequestFailed = isHeliusRequestFailure(error);
          lastError = error instanceof Error ? error.message : "Unknown wallet polling error";
          return [];
        });
        pagesFetched += 1;
        signatures.push(...rows);
        if (rows.length < env.walletPollSignaturePageSize) break;
        before = rows.at(-1)?.signature;
        if (page === env.walletPollMaxPagesPerCycle - 1) {
          paginationTruncated = true;
          truncatedWallets += 1;
        }
      }

      const cursorState = resolveWalletPollCursor({
        previousCommittedSignature: wallet.lastSignature,
        previousPendingNewestSignature: pendingNewestSignature ?? null,
        firstFetchedSignature: signatures[0]?.signature ?? null,
        lastFetchedSignature: signatures.at(-1)?.signature ?? null,
        truncated: paginationTruncated
      });
      for (const signature of [...signatures].reverse()) {
        let signatureFailed = false;
        const parsedEvent = await walletTrackingService.safeProcessSignature(wallet.id, signature.signature, {
          evaluateBuyOpportunity: true,
          advanceCursor: false,
          onError: (error) => {
            signatureFailed = true;
            processingFailed = true;
            if (isHeliusRequestFailure(error)) heliusRequestFailed = true;
            lastError = error instanceof Error ? error.message : "Unknown signature-processing error";
          }
        });
        if (!signatureFailed && parsedEvent) {
          transactionsParsed += 1;
          lastProcessedSignature = signature.signature;
          if (["BUY", "SELL"].includes(parsedEvent.eventType)) verifiedSwaps += 1;
          if (Number.isFinite(parsedEvent.parserConfidence)) parserConfidences.push(parsedEvent.parserConfidence);
        }
        signaturesProcessed += 1;
      }
      const succeeded = !pollFailed && !processingFailed;
      if (succeeded) {
        if (cursorState.continuationBeforeSignature && cursorState.pendingNewestSignature) {
          await trackedWalletRepository.savePollContinuation(wallet.id, {
            beforeSignature: cursorState.continuationBeforeSignature,
            pendingNewestSignature: cursorState.pendingNewestSignature
          });
        } else {
          await trackedWalletRepository.markPollSucceeded(
            wallet.id,
            cursorState.committedSignature ?? undefined
          );
        }
      } else {
        await trackedWalletRepository.markPollFailed(wallet.id);
      }
      const parserConfidence = parserConfidences.length
        ? parserConfidences.reduce((sum, value) => sum + value, 0) / parserConfidences.length
        : null;
      await walletPollAttemptRepository.finish({
        id: attempt.id,
        succeeded,
        heliusRequestFailed,
        noNewSignatures: signatures.length === 0 && !pollFailed,
        signaturesRetrieved: signatures.length,
        transactionsParsed,
        verifiedSwaps,
        pagesFetched,
        paginationTruncated,
        cursorAdvanced: succeeded && cursorState.cursorAdvanced,
        lastProcessedSignature: lastProcessedSignature ?? cursorState.committedSignature ?? wallet.lastSignature,
        parserConfidence,
        nextPollDueAt: new Date(Date.now() + intervalForWallet(wallet.trackingStatus)),
        errorMessage: lastError
      });
    }
    await runtimeSafetyService.heartbeat("wallet-tracking", "OK", {
      wallets: wallets.length,
      signaturesProcessed,
      truncatedWallets
    }).catch(() => undefined);
  } catch (error) {
    await runtimeSafetyService.heartbeat("wallet-tracking", "ERROR", {
      error: error instanceof Error ? error.message : String(error)
    }).catch(() => undefined);
    logger.warn("Wallet polling skipped because wallet storage is unavailable", { error: error instanceof Error ? error.message : "Unknown error" });
  } finally {
    walletPollRunning = false;
  }
}

async function subscribeActiveWallets() {
  if (!env.enableSolanaReadWebSocket || !solanaReadWebSocketManager.isConfigured()) return;
  try {
    const wallets = await trackedWalletRepository.active();
    for (const wallet of wallets) {
      await walletSubscriptionOrchestrator.subscribe(wallet, (signature) => {
        void walletTrackingService.safeProcessSignature(wallet.id, signature, { evaluateBuyOpportunity: true });
      });
    }
  } catch (error) {
    logger.warn("Wallet websocket subscription skipped because wallet storage is unavailable", { error: error instanceof Error ? error.message : "Unknown error" });
  }
}

async function discoverAndRotate(reason: "scheduled" | "bootstrap_below_floor") {
  if (!env.enableCandidateDiscovery) return;
  const cooldownSeconds = Math.max(60 * 60,
    Math.floor(env.walletDiscoveryIntervalHours * 60 * 60 * 0.9));
  const acquired = await runtimeSafetyService.acquireCooldown(
    "smart-wallet-discovery",
    cooldownSeconds,
    { version: env.enableSmartWalletDiscoveryV2 ? "trade_first_v2" : "legacy", reason }
  ).catch(() => false);
  if (!acquired) {
    logger.info("[SMART_WALLET_DISCOVERY_COOLDOWN_ACTIVE]", { cooldownSeconds, reason });
    return;
  }
  const discovery = env.enableSmartWalletDiscoveryV2
    ? smartWalletDiscoveryV2Service.discoverTradeFirstSmartWallets()
    : smartWalletDiscoveryService.discoverCandidateWalletsFromDex();
  await discovery.catch((error) => logger.warn("Scheduled smart-wallet discovery failed", {
    reason,
    error: error instanceof Error ? error.message : "Unknown error"
  }));
}

async function runWalletSelectionCycle(reason: "scheduled" | "bootstrap_below_floor") {
  if (walletCycleRunning) {
    logger.info("[WALLET_SELECTION_CYCLE_SKIPPED_RUNNING]", { reason });
    return;
  }
  walletCycleRunning = true;
  try {
    // Selection intentionally precedes polling. This breaks the zero-active
    // circular dependency: credible UNTESTED candidates first receive the
    // evidence-only LEARNING_POLL state, and only then are they polled.
    await discoverAndRotate(reason);
    const selected = env.enableWalletRanking
      ? await walletRebalanceService.rebalance()
      : null;
    await subscribeActiveWallets();

    await pollActiveWallets(true);

    // Poll results and provider lifecycle state must be persisted before the
    // final ranking rotates weak bootstrap wallets or qualifies healthy ones.
    const ranked = env.enableWalletRanking
      ? await walletRebalanceService.rebalance()
      : selected;
    await subscribeActiveWallets();

    if (ranked && ranked.learningActiveWalletCount < Math.max(5, env.minLearningWallets)) {
      logger.warn("[WALLET_BOOTSTRAP_BELOW_FLOOR]", {
        active: ranked.learningActiveWalletCount,
        minimum: Math.max(5, env.minLearningWallets)
      });
      await discoverAndRotate("bootstrap_below_floor");
    }
    logger.info("[WALLET_SELECTION_CYCLE_FINISHED]", {
      reason,
      selectedBeforePoll: selected?.activeWalletCount ?? null,
      activeAfterPoll: ranked?.activeWalletCount ?? null,
      learningAfterPoll: ranked?.learningActiveWalletCount ?? null
    });
  } finally {
    walletCycleRunning = false;
  }
}

export function startWalletTrackingWorker() {
  if (!env.enableSolanaWalletTracking) {
    logger.info("Solana wallet tracking is disabled.");
    return;
  }

  if (!solanaReadClient.isConfigured()) {
    logger.warn("Solana wallet tracking is enabled but a read-provider URL is missing.");
    return;
  }

  void runWalletSelectionCycle("bootstrap_below_floor")
    .catch((error) => logger.warn("Initial wallet selection/poll/ranking failed", {
      error: error instanceof Error ? error.message : "Unknown error"
    }));

  if (!interval) {
    const reconciliationInterval = reconciliationIntervalMs();
    interval = setInterval(() => {
      void pollActiveWallets();
    }, reconciliationInterval);
  }

  if (env.enableWalletRanking && !rankingInterval) {
    rankingInterval = setInterval(() => {
      void runWalletSelectionCycle("scheduled")
        .catch((error) => logger.warn("Scheduled wallet selection/poll/ranking failed", {
          error: error instanceof Error ? error.message : "Unknown error"
        }));
    }, env.walletRankingIntervalMinutes * 60_000);
  }

  if (env.enableCandidateDiscovery && !discoveryInterval) {
    discoveryInterval = setInterval(() => {
      void runWalletSelectionCycle("scheduled")
        .catch((error) => logger.warn("Scheduled wallet discovery cycle failed", {
          error: error instanceof Error ? error.message : "Unknown error"
        }));
    }, env.walletDiscoveryIntervalHours * 60 * 60_000);
  }

  logger.info("Solana wallet tracking worker started.", {
    websocketEnabled: env.enableSolanaReadWebSocket,
    configuredPollingIntervalMs: env.walletTrackingPollIntervalMs,
    pollingIntervalMs: reconciliationIntervalMs(),
    maxTrackedWallets: env.maxTrackedWallets,
    qualifiedWalletTarget: env.qualifiedWalletTarget,
    learningWalletRange: `${env.minLearningWallets}-${env.maxLearningWallets}`,
    preferredLearningWallets: env.preferredLearningWallets,
    combinedQualifiedAndLearningCap: Math.min(20, env.currentActiveWalletTarget)
    ,discoveryVersion: env.enableSmartWalletDiscoveryV2 ? "trade_first_v2" : "legacy"
  });
}
