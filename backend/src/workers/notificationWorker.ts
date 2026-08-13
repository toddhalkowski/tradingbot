import { notificationService } from "../services/notificationService.js";
import { notificationOutboxRepository } from "../db/repositories/notificationOutboxRepository.js";
import { telegramClient } from "../integrations/telegram/telegramClient.js";
import { env } from "../config/env.js";
import { logger } from "../utils/logger.js";
import { runtimeSafetyService } from "../services/runtimeSafetyService.js";

let interval: NodeJS.Timeout | null = null;
let running = false;

export const notificationWorker = {
  sendTokenAlert(tokenAddress: string) {
    return notificationService.sendTokenAlert(tokenAddress, { backgroundSave: true });
  }
};

async function deliverOutboxBatch() {
  if (running) return;
  running = true;
  try {
    await runtimeSafetyService.heartbeat("notification-outbox", "RUNNING").catch(() => undefined);
    const messages = await notificationOutboxRepository.claimBatch(10);
    let delivered = 0;
    let failed = 0;
    for (const message of messages) {
      const result = await telegramClient.sendMessage(message.message);
      if (result.ok) {
        await notificationOutboxRepository.markDelivered(message.id, {
          messageId: result.messageId,
          chatId: env.telegramChatId
        });
        delivered += 1;
        logger.info("[PAPER_TELEGRAM_OUTBOX_DELIVERED]", {
          eventType: message.eventType,
          queueLatencyMs: Date.now() - message.createdAt.getTime(),
          sendLatencyMs: result.latencyMs,
          attemptCount: message.attemptCount
        });
      } else {
        await notificationOutboxRepository.markFailed(
          message.id,
          message.attemptCount,
          result.errorMessage ?? "Telegram delivery failed."
        );
        failed += 1;
      }
    }
    await runtimeSafetyService.heartbeat("notification-outbox", "OK", {
      claimed: messages.length, delivered, failed
    }).catch(() => undefined);
  } catch (error) {
    await runtimeSafetyService.heartbeat("notification-outbox", "ERROR", {
      error: error instanceof Error ? error.message : "Unknown notification outbox error"
    }).catch(() => undefined);
    logger.warn("[NOTIFICATION_OUTBOX_WORKER_FAILED]", {
      error: error instanceof Error ? error.message : "Unknown notification outbox error"
    });
  } finally {
    running = false;
  }
}

export function startNotificationOutboxWorker(intervalMs = 1_000) {
  if (interval) return interval;
  if (!env.telegramNotificationsEnabled || !telegramClient.isConfigured()) {
    logger.warn("[NOTIFICATION_OUTBOX_DISABLED]", { reason: "Telegram is disabled or not configured." });
    return null;
  }
  void deliverOutboxBatch();
  interval = setInterval(() => void deliverOutboxBatch(), Math.max(500, intervalMs));
  return interval;
}
