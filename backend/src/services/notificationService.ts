import type { Notification } from "../../../shared/types.js";
import { getAlertRuleConfig } from "../config/alertRules.js";
import { env } from "../config/env.js";
import { alertMetricRepository } from "../db/repositories/alertMetricRepository.js";
import { notificationRepository } from "../db/repositories/notificationRepository.js";
import { pairRepository } from "../db/repositories/pairRepository.js";
import { tokenRepository } from "../db/repositories/tokenRepository.js";
import type { NormalizedDexPair } from "../integrations/dexScreener/dexScreenerTypes.js";
import { formatTelegramAlert, formatTelegramTestMessage } from "../integrations/telegram/telegramFormatter.js";
import { telegramClient } from "../integrations/telegram/telegramClient.js";
import { logger } from "../utils/logger.js";
import { elapsedMs, nowMs } from "../utils/time.js";
import { alertDeduplicationService } from "./alertDeduplicationService.js";
import { memeCoinSignalService } from "./memeCoinSignalService.js";
import { scoringService } from "./scoringService.js";
import { tokenEnrichmentService } from "./tokenEnrichmentService.js";

const ALERT_TYPE = "NEW_MEME_SIGNAL";

function timeout<T>(promise: Promise<T>, timeoutMs: number, label: string) {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs))
  ]);
}

function toNotification(alert: Awaited<ReturnType<typeof notificationRepository.latestAlerts>>[number]): Notification {
  return {
    id: alert.id,
    type: "AI_RECOMMENDATION",
    title: `${alert.recommendation}: $${alert.token.symbol}`,
    message: `Score ${alert.signalScore}/100. Telegram status: ${alert.status}. ${alert.errorMessage ?? ""}`.trim(),
    isRead: alert.status === "sent",
    relatedCoinId: alert.tokenId,
    createdAt: alert.createdAt.toISOString()
  };
}

async function saveAlertSnapshot(input: {
  pair: NormalizedDexPair;
  message: string;
  score: ReturnType<typeof scoringService.score>;
  telegramMessageId?: string;
  telegramOk: boolean;
  telegramError?: string;
  telegramMs: number;
  retryCount: number;
  enrichmentMs: number;
  scoringMs: number;
  totalToTelegramMs: number;
  pipelineStartedAt: number;
}) {
  const dbStartedAt = nowMs();
  const token = await tokenRepository.upsertToken(input.pair);
  const pair = await pairRepository.upsertPair(input.pair, token.id);
  const alert = await notificationRepository.createAlert({
    tokenId: token.id,
    pairId: pair.id,
    alertType: ALERT_TYPE,
    signalScore: input.score.score,
    recommendation: input.score.recommendation,
    message: input.message,
    telegramMessageId: input.telegramMessageId,
    telegramChatId: env.telegramChatId ? "configured" : undefined,
    sentAt: input.telegramOk ? new Date() : undefined,
    status: input.telegramOk ? "sent" : "failed",
    errorMessage: input.telegramError,
    retryCount: input.retryCount
  });
  const dbSaveMs = elapsedMs(dbStartedAt);
  const totalPipelineMs = elapsedMs(input.pipelineStartedAt);

  await alertMetricRepository.create({
    alertId: alert.id,
    tokenAddress: input.pair.tokenAddress,
    pairAddress: input.pair.pairAddress,
    enrichmentMs: input.enrichmentMs,
    scoringMs: input.scoringMs,
    telegramMs: input.telegramMs,
    dbSaveMs,
    totalToTelegramMs: input.totalToTelegramMs,
    totalPipelineMs,
    telegramFailed: !input.telegramOk,
    retryCount: input.retryCount
  });

  logger.info("[ALERT_LATENCY]", {
    token: input.pair.tokenSymbol,
    pairAddress: input.pair.pairAddress,
    enrichmentMs: input.enrichmentMs,
    scoringMs: input.scoringMs,
    telegramMs: input.telegramMs,
    dbMs: dbSaveMs,
    totalToTelegramMs: input.totalToTelegramMs,
    totalPipelineMs
  });

  return alert;
}

export const notificationService = {
  async getNotifications(): Promise<Notification[]> {
    const alerts = await notificationRepository.latestAlerts(50);
    return alerts.map(toNotification);
  },

  async markRead(id: string) {
    return {
      id,
      type: "AI_RECOMMENDATION" as const,
      title: "Alert reviewed",
      message: "Live alert history is stored as read-only records.",
      isRead: true,
      createdAt: new Date().toISOString()
    };
  },

  async sendTelegramTest() {
    const startedAt = nowMs();
    const result = await telegramClient.sendMessage(formatTelegramTestMessage());
    return {
      ok: result.ok,
      messageId: result.messageId,
      telegramResponseTimeMs: result.latencyMs,
      totalTimeMs: elapsedMs(startedAt),
      retryCount: result.retryCount,
      errorMessage: result.errorMessage
    };
  },

  async previewTokenAlert(tokenAddress: string) {
    const rules = getAlertRuleConfig();
    const enrichmentStartedAt = nowMs();
    const pair = await tokenEnrichmentService.enrichToken(rules.chainId, tokenAddress);
    if (!pair) {
      return { ok: false, reason: "No Solana pair found for token." };
    }
    const enrichmentMs = elapsedMs(enrichmentStartedAt);
    const filter = memeCoinSignalService.passesFilters(pair, rules);
    const scoringStartedAt = nowMs();
    const score = scoringService.score(pair, rules);
    const scoringMs = elapsedMs(scoringStartedAt);
    const message = formatTelegramAlert(pair, score);

    return {
      ok: filter.passed,
      filter,
      pair,
      score,
      message,
      enrichmentMs,
      scoringMs
    };
  },

  async sendTokenAlert(tokenAddress: string, options: { backgroundSave?: boolean } = {}) {
    const pipelineStartedAt = nowMs();
    const eventReceivedAt = new Date().toISOString();
    const rules = getAlertRuleConfig();

    const enrichmentStartedAt = nowMs();
    const pair = await tokenEnrichmentService.enrichToken(rules.chainId, tokenAddress);
    const enrichmentMs = elapsedMs(enrichmentStartedAt);
    if (!pair) {
      logger.warn("[ALERT_SKIPPED_INVALID]", { tokenAddress, reason: "No pair data" });
      return { ok: false, skipped: true, reason: "No Solana pair found." };
    }

    const duplicate = await alertDeduplicationService.shouldSkip(pair.chainId, pair.pairAddress, ALERT_TYPE, pair.tokenAddress);
    if (duplicate.skip) {
      logger.info("[ALERT_SKIPPED_DUPLICATE]", { token: pair.tokenSymbol, pairAddress: pair.pairAddress, reason: duplicate.reason });
      return { ok: true, skipped: true, reason: duplicate.reason, pair };
    }

    const filter = memeCoinSignalService.passesFilters(pair, rules);
    if (!filter.passed) {
      logger.info("[ALERT_SKIPPED_FILTER]", { token: pair.tokenSymbol, pairAddress: pair.pairAddress, reasons: filter.reasons });
      return { ok: true, skipped: true, reason: "filters", filter, pair };
    }

    const scoringStartedAt = nowMs();
    const score = scoringService.score(pair, rules);
    const scoringMs = elapsedMs(scoringStartedAt);
    if (score.recommendation === "IGNORE") {
      return { ok: true, skipped: true, reason: "score_ignore", pair, score };
    }

    const message = formatTelegramAlert(pair, score);
    const telegramStartedAt = nowMs();
    const telegramResult = await telegramClient.sendMessage(message);
    const telegramMs = elapsedMs(telegramStartedAt);
    const totalToTelegramMs = elapsedMs(pipelineStartedAt);
    alertDeduplicationService.markSent(pair.chainId, pair.pairAddress, ALERT_TYPE, pair.tokenAddress);

    const savePromise = timeout(
      saveAlertSnapshot({
        pair,
        message,
        score,
        telegramMessageId: telegramResult.messageId,
        telegramOk: telegramResult.ok,
        telegramError: telegramResult.errorMessage,
        telegramMs,
        retryCount: telegramResult.retryCount,
        enrichmentMs,
        scoringMs,
        totalToTelegramMs,
        pipelineStartedAt
      }),
      env.dbWriteTimeoutMs,
      "Alert database save"
    ).catch((error) => {
      logger.error("[ALERT_DB_SAVE_FAILED]", {
        token: pair.tokenSymbol,
        pairAddress: pair.pairAddress,
        error: error instanceof Error ? error.message : "Unknown database save error"
      });
      return undefined;
    });

    if (options.backgroundSave) {
      void savePromise;
    } else {
      await savePromise;
    }

    return {
      ok: telegramResult.ok,
      eventReceivedAt,
      telegramMessageId: telegramResult.messageId,
      telegramError: telegramResult.errorMessage,
      totalToTelegramMs,
      telegramMs,
      retryCount: telegramResult.retryCount,
      pair,
      score
    };
  }
};
