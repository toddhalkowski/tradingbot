import { prisma } from "../client.js";
import { insertNotificationOutbox, type NotificationOutboxInput } from "./notificationOutboxRepository.js";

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
    priceImpactBps?: number;
    networkFeeUsd?: number;
    routingFeeUsd?: number;
    fillRatio?: number;
    executionDetailsJson?: Record<string, unknown>;
    notificationOutbox?: NotificationOutboxInput;
  }) {
    return prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ id: string }>>`
        INSERT INTO paper_fills (
          paper_order_id, paper_position_id, side, fill_price_usd, fill_size_usd,
          fill_token_amount, fee_usd, slippage_bps, market_price_usd, market_snapshot_json,
          price_impact_bps, network_fee_usd, routing_fee_usd, fill_ratio, execution_details_json
        )
        VALUES (
          ${input.paperOrderId}::uuid, ${input.paperPositionId ?? null}::uuid, ${input.side},
          ${input.fillPriceUsd}, ${input.fillSizeUsd}, ${input.fillTokenAmount}, ${input.feeUsd},
          ${input.slippageBps}, ${input.marketPriceUsd}, ${input.marketSnapshotJson ?? null},
          ${input.priceImpactBps ?? 0}, ${input.networkFeeUsd ?? 0}, ${input.routingFeeUsd ?? 0},
          ${input.fillRatio ?? 1}, ${input.executionDetailsJson ? JSON.stringify(input.executionDetailsJson) : null}::jsonb
        )
        RETURNING id
      `;
      const paperFillId = rows[0].id;
      if (input.notificationOutbox) {
        await insertNotificationOutbox(tx, input.notificationOutbox, paperFillId);
      }
      const snapshot = input.marketSnapshotJson && typeof input.marketSnapshotJson === "object"
        ? input.marketSnapshotJson as Record<string, unknown> : {};
      const priceNative = Number(snapshot.priceNative ?? 0);
      const quoteToken = snapshot.quoteToken && typeof snapshot.quoteToken === "object"
        ? snapshot.quoteToken as Record<string, unknown> : {};
      const quoteTokenSymbol = typeof quoteToken.symbol === "string" ? quoteToken.symbol : null;
      await tx.$executeRaw`
        INSERT INTO execution_quote_calibrations (
          paper_fill_id, paper_order_id, paper_position_id, strategy_lane, side,
          token_address, quote_token_symbol, requested_notional_usd, requested_token_amount,
          market_price_usd, price_native, simulated_slippage_bps,
          simulated_price_impact_bps
        )
        SELECT ${paperFillId}::uuid, ${input.paperOrderId}::uuid,
          ${input.paperPositionId ?? null}::uuid, p.strategy_lane, ${input.side},
          o.token_address, ${quoteTokenSymbol}, ${input.fillSizeUsd}, ${input.fillTokenAmount},
          ${input.marketPriceUsd}, ${Number.isFinite(priceNative) && priceNative > 0 ? priceNative : null},
          ${input.slippageBps}, ${input.priceImpactBps ?? 0}
        FROM paper_orders o
        LEFT JOIN paper_positions p ON p.id = ${input.paperPositionId ?? null}::uuid
        WHERE o.id = ${input.paperOrderId}::uuid
        ON CONFLICT (paper_fill_id) DO NOTHING
      `;
      return { id: paperFillId };
    });
  },

  async listForPosition(positionId: string) {
    const rows = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT id, paper_order_id AS "paperOrderId", paper_position_id AS "paperPositionId", side,
        fill_price_usd AS "fillPriceUsd", fill_size_usd AS "fillSizeUsd",
        fill_token_amount AS "fillTokenAmount", fee_usd AS "feeUsd", slippage_bps AS "slippageBps",
        market_price_usd AS "marketPriceUsd", price_impact_bps AS "priceImpactBps",
        network_fee_usd AS "networkFeeUsd", routing_fee_usd AS "routingFeeUsd",
        fill_ratio AS "fillRatio", execution_details_json AS "executionDetailsJson",
        filled_at AS "filledAt", created_at AS "createdAt"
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
      networkFeeUsd: Number((row.networkFeeUsd as { toString(): string }).toString()),
      routingFeeUsd: Number((row.routingFeeUsd as { toString(): string }).toString()),
      fillRatio: Number((row.fillRatio as { toString(): string }).toString()),
      filledAt: (row.filledAt as Date).toISOString(),
      createdAt: (row.createdAt as Date).toISOString()
    }));
  }
};
