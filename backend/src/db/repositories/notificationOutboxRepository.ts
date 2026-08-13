import { Prisma } from "@prisma/client";
import { prisma } from "../client.js";

export type NotificationOutboxInput = {
  eventType: "PAPER_BUY_FILLED" | "PAPER_SELL_FILLED";
  dedupeKey: string;
  message: string;
  payloadJson?: Record<string, unknown>;
  paperOrderId: string;
  paperPositionId?: string | null;
};

export type ClaimedNotification = {
  id: string;
  eventType: string;
  message: string;
  attemptCount: number;
  createdAt: Date;
};

export async function insertNotificationOutbox(
  tx: Prisma.TransactionClient,
  input: NotificationOutboxInput,
  paperFillId: string
) {
  await tx.$executeRaw`
    INSERT INTO notification_outbox (
      event_type, dedupe_key, message, payload_json,
      paper_order_id, paper_fill_id, paper_position_id
    ) VALUES (
      ${input.eventType}, ${input.dedupeKey}, ${input.message},
      ${input.payloadJson ? JSON.stringify(input.payloadJson) : null}::jsonb,
      ${input.paperOrderId}::uuid, ${paperFillId}::uuid, ${input.paperPositionId ?? null}::uuid
    )
    ON CONFLICT (dedupe_key) DO NOTHING
  `;
}

export const notificationOutboxRepository = {
  async claimBatch(limit = 10) {
    return prisma.$queryRaw<ClaimedNotification[]>`
      WITH due AS (
        SELECT id
        FROM notification_outbox
        WHERE (
          status IN ('PENDING', 'RETRY')
          OR (status = 'PROCESSING' AND locked_at < now() - interval '5 minutes')
        )
          AND available_at <= now()
        ORDER BY created_at ASC
        FOR UPDATE SKIP LOCKED
        LIMIT ${Math.max(1, Math.min(limit, 50))}
      )
      UPDATE notification_outbox outbox
      SET status = 'PROCESSING', locked_at = now(),
          attempt_count = attempt_count + 1, updated_at = now()
      FROM due
      WHERE outbox.id = due.id
      RETURNING outbox.id, outbox.event_type AS "eventType", outbox.message,
        outbox.attempt_count AS "attemptCount", outbox.created_at AS "createdAt"
    `;
  },

  async markDelivered(id: string, result: { messageId?: string; chatId?: string }) {
    await prisma.$executeRaw`
      UPDATE notification_outbox
      SET status = 'DELIVERED', delivered_at = now(), locked_at = NULL,
          telegram_message_id = ${result.messageId ?? null}, telegram_chat_id = ${result.chatId ?? null},
          last_error = NULL, updated_at = now()
      WHERE id = ${id}::uuid
    `;
  },

  async markFailed(id: string, attemptCount: number, error: string) {
    const terminal = attemptCount >= 8;
    const delaySeconds = Math.min(900, 5 * (2 ** Math.max(0, attemptCount - 1)));
    await prisma.$executeRaw`
      UPDATE notification_outbox
      SET status = ${terminal ? "FAILED" : "RETRY"}, locked_at = NULL,
          available_at = CASE WHEN ${terminal} THEN available_at
            ELSE now() + make_interval(secs => ${delaySeconds}) END,
          last_error = ${error.slice(0, 1000)}, updated_at = now()
      WHERE id = ${id}::uuid
    `;
  }
};
