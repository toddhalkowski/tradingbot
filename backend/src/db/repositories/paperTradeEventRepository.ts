import { prisma } from "../client.js";

export const paperTradeEventRepository = {
  async create(input: {
    paperPositionId?: string | null;
    paperOrderId?: string | null;
    eventType: string;
    title: string;
    message: string;
    priceUsd?: number | null;
    pnlUsd?: number | null;
    pnlPercent?: number | null;
    tokenAmount?: number | null;
    positionSizeUsd?: number | null;
    metadataJson?: unknown;
  }) {
    const rows = await prisma.$queryRaw<Array<{ id: string; createdAt: Date }>>`
      INSERT INTO paper_trade_events (
        paper_position_id, paper_order_id, event_type, title, message, price_usd, pnl_usd,
        pnl_percent, token_amount, position_size_usd, metadata_json
      )
      VALUES (
        ${input.paperPositionId ?? null}::uuid, ${input.paperOrderId ?? null}::uuid, ${input.eventType},
        ${input.title}, ${input.message}, ${input.priceUsd ?? null}, ${input.pnlUsd ?? null},
        ${input.pnlPercent ?? null}, ${input.tokenAmount ?? null}, ${input.positionSizeUsd ?? null},
        ${input.metadataJson ?? null}
      )
      RETURNING id, created_at AS "createdAt"
    `;
    return { id: rows[0].id, createdAt: rows[0].createdAt.toISOString() };
  },

  async list(input: { positionId?: string; limit?: number } = {}) {
    const rows = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT id, paper_position_id AS "paperPositionId", paper_order_id AS "paperOrderId",
        event_type AS "eventType", title, message, price_usd AS "priceUsd", pnl_usd AS "pnlUsd",
        pnl_percent AS "pnlPercent", token_amount AS "tokenAmount", position_size_usd AS "positionSizeUsd",
        metadata_json AS "metadataJson",
        created_at AS "createdAt"
       FROM paper_trade_events
       WHERE ($1::uuid IS NULL OR paper_position_id = $1::uuid)
       ORDER BY created_at DESC
       LIMIT $2`,
      input.positionId ?? null,
      Math.min(input.limit ?? 100, 250)
    );
    return rows.map((row) => ({
      id: String(row.id),
      paperPositionId: row.paperPositionId ? String(row.paperPositionId) : null,
      paperOrderId: row.paperOrderId ? String(row.paperOrderId) : null,
      eventType: String(row.eventType),
      title: String(row.title),
      message: String(row.message),
      priceUsd: row.priceUsd === null ? null : Number((row.priceUsd as { toString(): string }).toString()),
      pnlUsd: row.pnlUsd === null ? null : Number((row.pnlUsd as { toString(): string }).toString()),
      pnlPercent: row.pnlPercent === null ? null : Number((row.pnlPercent as { toString(): string }).toString()),
      tokenAmount: row.tokenAmount === null ? null : Number((row.tokenAmount as { toString(): string }).toString()),
      positionSizeUsd: row.positionSizeUsd === null ? null : Number((row.positionSizeUsd as { toString(): string }).toString()),
      metadataJson: row.metadataJson ?? null,
      createdAt: (row.createdAt as Date).toISOString()
    }));
  }
};
