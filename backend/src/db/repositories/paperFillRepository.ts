import { prisma } from "../client.js";

export const paperFillRepository = {
  async create(input: {
    paperOrderId: string;
    paperPositionId?: string | null;
    side: "BUY" | "SELL";
    fillPriceUsd: number;
    fillSizeUsd: number;
    fillTokenAmount: number;
    feeUsd: number;
    slippageBps: number;
    marketPriceUsd: number;
    marketSnapshotJson?: unknown;
  }) {
    const rows = await prisma.$queryRaw<Array<{ id: string }>>`
      INSERT INTO paper_fills (
        paper_order_id, paper_position_id, side, fill_price_usd, fill_size_usd,
        fill_token_amount, fee_usd, slippage_bps, market_price_usd, market_snapshot_json
      )
      VALUES (
        ${input.paperOrderId}::uuid, ${input.paperPositionId ?? null}::uuid, ${input.side},
        ${input.fillPriceUsd}, ${input.fillSizeUsd}, ${input.fillTokenAmount}, ${input.feeUsd},
        ${input.slippageBps}, ${input.marketPriceUsd}, ${input.marketSnapshotJson ?? null}
      )
      RETURNING id
    `;
    return { id: rows[0].id };
  },

  async listForPosition(positionId: string) {
    const rows = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT id, paper_order_id AS "paperOrderId", paper_position_id AS "paperPositionId", side,
        fill_price_usd AS "fillPriceUsd", fill_size_usd AS "fillSizeUsd",
        fill_token_amount AS "fillTokenAmount", fee_usd AS "feeUsd", slippage_bps AS "slippageBps",
        market_price_usd AS "marketPriceUsd", filled_at AS "filledAt", created_at AS "createdAt"
       FROM paper_fills
       WHERE paper_position_id = $1::uuid
       ORDER BY filled_at ASC`,
      positionId
    );
    return rows.map((row) => ({
      ...row,
      fillPriceUsd: Number((row.fillPriceUsd as { toString(): string }).toString()),
      fillSizeUsd: Number((row.fillSizeUsd as { toString(): string }).toString()),
      fillTokenAmount: Number((row.fillTokenAmount as { toString(): string }).toString()),
      feeUsd: Number((row.feeUsd as { toString(): string }).toString()),
      marketPriceUsd: Number((row.marketPriceUsd as { toString(): string }).toString()),
      filledAt: (row.filledAt as Date).toISOString(),
      createdAt: (row.createdAt as Date).toISOString()
    }));
  }
};
