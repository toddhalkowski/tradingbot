import { prisma } from "../client.js";

export type WalletEventRecord = {
  id: string;
  walletId: string;
  transactionId: string | null;
  eventType: string;
  tokenMint: string | null;
  tokenSymbol: string | null;
  tokenName: string | null;
  amount: { toString(): string } | number | null;
  priceUsd: { toString(): string } | number | null;
  valueUsd: { toString(): string } | number | null;
  solChange: { toString(): string } | number | null;
  quoteToken: string | null;
  parserConfidence: number;
  dexScreenerUrl: string | null;
  pairAddress: string | null;
  marketCap: { toString(): string } | number | null;
  liquidityUsd: { toString(): string } | number | null;
  volume24h: { toString(): string } | number | null;
  eventTime: Date | null;
  createdAt: Date;
};

function toNumber(value: { toString(): string } | number | null | undefined) {
  if (value === null || value === undefined) return null;
  return Number(value.toString());
}

export function mapWalletEvent(row: WalletEventRecord) {
  return {
    id: row.id,
    walletId: row.walletId,
    transactionId: row.transactionId,
    eventType: row.eventType,
    tokenMint: row.tokenMint,
    tokenSymbol: row.tokenSymbol,
    tokenName: row.tokenName,
    amount: toNumber(row.amount),
    priceUsd: toNumber(row.priceUsd),
    valueUsd: toNumber(row.valueUsd),
    solChange: toNumber(row.solChange),
    quoteToken: row.quoteToken,
    parserConfidence: row.parserConfidence,
    dexScreenerUrl: row.dexScreenerUrl,
    pairAddress: row.pairAddress,
    marketCap: toNumber(row.marketCap),
    liquidityUsd: toNumber(row.liquidityUsd),
    volume24h: toNumber(row.volume24h),
    eventTime: row.eventTime?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString()
  };
}

export const walletEventRepository = {
  async create(input: {
    walletId: string;
    transactionId?: string;
    eventType: string;
    tokenMint?: string;
    tokenSymbol?: string | null;
    tokenName?: string | null;
    amount?: number;
    priceUsd?: number | null;
    valueUsd?: number | null;
    solChange?: number;
    quoteToken?: string | null;
    parserConfidence: number;
    dexScreenerUrl?: string | null;
    pairAddress?: string | null;
    marketCap?: number | null;
    liquidityUsd?: number | null;
    volume24h?: number | null;
    eventTime?: Date;
  }) {
    const rows = await prisma.$queryRaw<WalletEventRecord[]>`
      INSERT INTO wallet_events (
        wallet_id, transaction_id, event_type, token_mint, token_symbol, token_name, amount,
        price_usd, value_usd, sol_change, quote_token, parser_confidence, dex_screener_url,
        pair_address, market_cap, liquidity_usd, volume_24h, event_time
      )
      VALUES (
        ${input.walletId}::uuid, ${input.transactionId ?? null}::uuid, ${input.eventType}, ${input.tokenMint ?? null},
        ${input.tokenSymbol ?? null}, ${input.tokenName ?? null}, ${input.amount ?? null}, ${input.priceUsd ?? null},
        ${input.valueUsd ?? null}, ${input.solChange ?? null}, ${input.quoteToken ?? null}, ${input.parserConfidence},
        ${input.dexScreenerUrl ?? null}, ${input.pairAddress ?? null}, ${input.marketCap ?? null},
        ${input.liquidityUsd ?? null}, ${input.volume24h ?? null}, ${input.eventTime ?? null}
      )
      RETURNING
        id, wallet_id AS "walletId", transaction_id AS "transactionId", event_type AS "eventType",
        token_mint AS "tokenMint", token_symbol AS "tokenSymbol", token_name AS "tokenName", amount,
        price_usd AS "priceUsd", value_usd AS "valueUsd", sol_change AS "solChange", quote_token AS "quoteToken",
        parser_confidence AS "parserConfidence", dex_screener_url AS "dexScreenerUrl", pair_address AS "pairAddress",
        market_cap AS "marketCap", liquidity_usd AS "liquidityUsd", volume_24h AS "volume24h",
        event_time AS "eventTime", created_at AS "createdAt"
    `;
    return rows[0];
  },

  async list(walletId: string, limit = 50) {
    return prisma.$queryRaw<WalletEventRecord[]>`
      SELECT
        id, wallet_id AS "walletId", transaction_id AS "transactionId", event_type AS "eventType",
        token_mint AS "tokenMint", token_symbol AS "tokenSymbol", token_name AS "tokenName", amount,
        price_usd AS "priceUsd", value_usd AS "valueUsd", sol_change AS "solChange", quote_token AS "quoteToken",
        parser_confidence AS "parserConfidence", dex_screener_url AS "dexScreenerUrl", pair_address AS "pairAddress",
        market_cap AS "marketCap", liquidity_usd AS "liquidityUsd", volume_24h AS "volume24h",
        event_time AS "eventTime", created_at AS "createdAt"
      FROM wallet_events
      WHERE wallet_id = ${walletId}::uuid
      ORDER BY event_time DESC NULLS LAST, created_at DESC
      LIMIT ${limit}
    `;
  },

  async recentBuySell(walletId: string, limit = 20) {
    return prisma.$queryRaw<WalletEventRecord[]>`
      SELECT
        id, wallet_id AS "walletId", transaction_id AS "transactionId", event_type AS "eventType",
        token_mint AS "tokenMint", token_symbol AS "tokenSymbol", token_name AS "tokenName", amount,
        price_usd AS "priceUsd", value_usd AS "valueUsd", sol_change AS "solChange", quote_token AS "quoteToken",
        parser_confidence AS "parserConfidence", dex_screener_url AS "dexScreenerUrl", pair_address AS "pairAddress",
        market_cap AS "marketCap", liquidity_usd AS "liquidityUsd", volume_24h AS "volume24h",
        event_time AS "eventTime", created_at AS "createdAt"
      FROM wallet_events
      WHERE wallet_id = ${walletId}::uuid AND event_type IN ('BUY', 'SELL')
      ORDER BY event_time DESC NULLS LAST, created_at DESC
      LIMIT ${limit}
    `;
  },

  async countTopWalletEventsForToken(tokenAddress: string, minutes = 15) {
    const rows = await prisma.$queryRaw<Array<{ buys: number; sells: number }>>`
      SELECT
        COUNT(DISTINCT we.wallet_id) FILTER (WHERE we.event_type = 'BUY')::int AS buys,
        COUNT(DISTINCT we.wallet_id) FILTER (WHERE we.event_type = 'SELL')::int AS sells
      FROM wallet_events we
      JOIN tracked_wallets tw ON tw.id = we.wallet_id
      WHERE lower(we.token_mint) = lower(${tokenAddress})
        AND COALESCE(we.event_time, we.created_at) >= now() - make_interval(mins => ${minutes}::int)
        AND tw.is_active = true
        AND (
          tw.tracking_status IN ('ACTIVE_TOP', 'ACTIVE_TOP_150', 'TRACKING', 'active_top', 'active')
          OR tw.is_manually_pinned = true
        )
    `;
    return {
      buyClusterCount: rows[0]?.buys ?? 0,
      sellClusterCount: rows[0]?.sells ?? 0
    };
  }
};
