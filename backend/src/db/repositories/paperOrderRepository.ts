import { Prisma } from "@prisma/client";
import { prisma } from "../client.js";

type DecimalLike = { toString(): string } | number | null;

export type PaperOrderRecord = {
  id: string;
  paperAccountId: string;
  buySignalId: string | null;
  positionId: string | null;
  chainId: string;
  tokenAddress: string;
  pairAddress: string;
  tokenName: string | null;
  tokenSymbol: string | null;
  side: string;
  orderType: string;
  status: string;
  requestedSizeUsd: DecimalLike;
  marketPriceUsd: DecimalLike;
  simulatedFillPriceUsd: DecimalLike;
  simulatedSlippageBps: number;
  simulatedFeeUsd: DecimalLike;
  filledSizeUsd: DecimalLike;
  filledTokenAmount: DecimalLike;
  rejectionReason: string | null;
  strategyReason: string | null;
  createdAt: Date;
  filledAt: Date | null;
  updatedAt: Date;
};

const numberOrNull = (value: DecimalLike) => value === null || value === undefined ? null : Number(value.toString());

export function mapPaperOrder(row: PaperOrderRecord) {
  return {
    ...row,
    requestedSizeUsd: numberOrNull(row.requestedSizeUsd),
    marketPriceUsd: numberOrNull(row.marketPriceUsd),
    simulatedFillPriceUsd: numberOrNull(row.simulatedFillPriceUsd),
    simulatedFeeUsd: numberOrNull(row.simulatedFeeUsd),
    filledSizeUsd: numberOrNull(row.filledSizeUsd),
    filledTokenAmount: numberOrNull(row.filledTokenAmount),
    createdAt: row.createdAt.toISOString(),
    filledAt: row.filledAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString()
  };
}

const selectOrder = `
  id, paper_account_id AS "paperAccountId", buy_signal_id AS "buySignalId", position_id AS "positionId",
  chain_id AS "chainId", token_address AS "tokenAddress", pair_address AS "pairAddress",
  token_name AS "tokenName", token_symbol AS "tokenSymbol", side, order_type AS "orderType",
  status, requested_size_usd AS "requestedSizeUsd", market_price_usd AS "marketPriceUsd",
  simulated_fill_price_usd AS "simulatedFillPriceUsd", simulated_slippage_bps AS "simulatedSlippageBps",
  simulated_fee_usd AS "simulatedFeeUsd", filled_size_usd AS "filledSizeUsd",
  filled_token_amount AS "filledTokenAmount", rejection_reason AS "rejectionReason",
  strategy_reason AS "strategyReason", created_at AS "createdAt", filled_at AS "filledAt",
  updated_at AS "updatedAt"
`;

export const paperOrderRepository = {
  async createPending(input: {
    paperAccountId: string;
    buySignalId?: string | null;
    positionId?: string | null;
    chainId: string;
    tokenAddress: string;
    pairAddress: string;
    tokenName?: string | null;
    tokenSymbol?: string | null;
    side: "BUY" | "SELL";
    orderType: string;
    requestedSizeUsd?: number | null;
    marketPriceUsd?: number | null;
    strategyReason?: string | null;
  }) {
    const rows = await prisma.$queryRaw<PaperOrderRecord[]>`
      INSERT INTO paper_orders (
        paper_account_id, buy_signal_id, position_id, chain_id, token_address, pair_address,
        token_name, token_symbol, side, order_type, requested_size_usd, market_price_usd, strategy_reason
      )
      VALUES (
        ${input.paperAccountId}::uuid, ${input.buySignalId ?? null}::uuid, ${input.positionId ?? null}::uuid,
        ${input.chainId}, ${input.tokenAddress}, ${input.pairAddress}, ${input.tokenName ?? null},
        ${input.tokenSymbol ?? null}, ${input.side}, ${input.orderType}, ${input.requestedSizeUsd ?? null},
        ${input.marketPriceUsd ?? null}, ${input.strategyReason ?? null}
      )
      RETURNING ${Prisma.raw(selectOrder)}
    `;
    return mapPaperOrder(rows[0]);
  },

  async markFilled(input: {
    id: string;
    positionId?: string | null;
    marketPriceUsd: number;
    fillPriceUsd: number;
    slippageBps: number;
    feeUsd: number;
    filledSizeUsd: number;
    filledTokenAmount: number;
  }) {
    const rows = await prisma.$queryRaw<PaperOrderRecord[]>`
      UPDATE paper_orders
      SET position_id = COALESCE(${input.positionId ?? null}::uuid, position_id),
          status = 'FILLED',
          market_price_usd = ${input.marketPriceUsd},
          simulated_fill_price_usd = ${input.fillPriceUsd},
          simulated_slippage_bps = ${input.slippageBps},
          simulated_fee_usd = ${input.feeUsd},
          filled_size_usd = ${input.filledSizeUsd},
          filled_token_amount = ${input.filledTokenAmount},
          filled_at = now(),
          updated_at = now()
      WHERE id = ${input.id}::uuid
      RETURNING ${Prisma.raw(selectOrder)}
    `;
    return mapPaperOrder(rows[0]);
  },

  async markRejected(id: string, rejectionReason: string) {
    const rows = await prisma.$queryRaw<PaperOrderRecord[]>`
      UPDATE paper_orders
      SET status = 'REJECTED', rejection_reason = ${rejectionReason}, updated_at = now()
      WHERE id = ${id}::uuid
      RETURNING ${Prisma.raw(selectOrder)}
    `;
    return mapPaperOrder(rows[0]);
  },

  async list(limit = 100) {
    const rows = await prisma.$queryRawUnsafe<PaperOrderRecord[]>(
      `SELECT ${selectOrder} FROM paper_orders ORDER BY created_at DESC LIMIT $1`,
      Math.min(limit, 250)
    );
    return rows.map(mapPaperOrder);
  }
};
