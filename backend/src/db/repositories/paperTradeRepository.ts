import { prisma } from "../client.js";

export const paperTradeRepository = {
  async createFromBuySignal(signal: {
    id: string;
    tokenAddress: string;
    pairAddress: string;
    priceUsd: number | null;
    marketCap: number | null;
    liquidityUsd: number | null;
    suggestedPositionUsd: number | null;
  }) {
    if (!signal.priceUsd || !signal.suggestedPositionUsd) {
      throw new Error("Cannot create paper trade without entry price and suggested position size.");
    }

    const rows = await prisma.$queryRaw<Array<{
      id: string;
      buySignalId: string | null;
      tokenAddress: string;
      pairAddress: string;
      entryPrice: { toString(): string } | number;
      positionSizeUsd: { toString(): string } | number;
      status: string;
      createdAt: Date;
    }>>`
      INSERT INTO paper_trades (
        buy_signal_id, token_address, pair_address, entry_price, entry_market_cap,
        entry_liquidity, position_size_usd, current_price, current_value_usd, max_price_after_entry
      )
      VALUES (
        ${signal.id}::uuid, ${signal.tokenAddress}, ${signal.pairAddress}, ${signal.priceUsd}, ${signal.marketCap},
        ${signal.liquidityUsd}, ${signal.suggestedPositionUsd}, ${signal.priceUsd}, ${signal.suggestedPositionUsd},
        ${signal.priceUsd}
      )
      RETURNING id, buy_signal_id AS "buySignalId", token_address AS "tokenAddress", pair_address AS "pairAddress",
        entry_price AS "entryPrice", position_size_usd AS "positionSizeUsd", status, created_at AS "createdAt"
    `;

    return {
      ...rows[0],
      entryPrice: Number(rows[0].entryPrice.toString()),
      positionSizeUsd: Number(rows[0].positionSizeUsd.toString()),
      createdAt: rows[0].createdAt.toISOString()
    };
  }
};
