import { env } from "../../config/env.js";
import { withRetry } from "../../utils/retry.js";

export type TelegramSendResult = {
  ok: boolean;
  messageId?: string;
  latencyMs: number;
  retryCount: number;
  errorMessage?: string;
};

async function postTelegramMessage(text: string) {
  if (!env.telegramBotToken || !env.telegramChatId) {
    throw new Error("Telegram is not configured.");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.telegramTimeoutMs);

  try {
    const response = await fetch(`${env.telegramApiBaseUrl}/bot${env.telegramBotToken}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: env.telegramChatId,
        text,
        parse_mode: "MarkdownV2",
        disable_web_page_preview: !env.telegramLinkPreviewEnabled
      }),
      signal: controller.signal
    });

    const data = (await response.json().catch(() => ({}))) as { ok?: boolean; result?: { message_id?: number }; description?: string };
    if (!response.ok || !data.ok) {
      throw new Error(data.description || `Telegram request failed: ${response.status}`);
    }

    return String(data.result?.message_id ?? "");
  } finally {
    clearTimeout(timeout);
  }
}

export const telegramClient = {
  isConfigured() {
    return Boolean(env.telegramBotToken && env.telegramChatId);
  },

  async sendMessage(text: string): Promise<TelegramSendResult> {
    const startedAt = Date.now();
    if (!env.telegramNotificationsEnabled) {
      return {
        ok: false,
        latencyMs: Date.now() - startedAt,
        retryCount: 0,
        errorMessage: "Telegram sending is disabled by TELEGRAM_NOTIFICATIONS_ENABLED."
      };
    }

    try {
      const result = await withRetry(() => postTelegramMessage(text), {
        retries: 1,
        delayMs: 250,
        shouldRetry: (error) => {
          const message = error instanceof Error ? error.message : "";
          return message.includes("429") || message.includes("500") || message.includes("timeout") || message.includes("aborted");
        }
      });

      return {
        ok: true,
        messageId: result.value,
        latencyMs: Date.now() - startedAt,
        retryCount: result.retries
      };
    } catch (error) {
      return {
        ok: false,
        latencyMs: Date.now() - startedAt,
        retryCount: 1,
        errorMessage: error instanceof Error ? error.message : "Telegram send failed."
      };
    }
  }
};
