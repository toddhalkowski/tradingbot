import { prisma } from "../client.js";

export type WalletBalanceRecord = {
  id: string;
  walletId: string;
  tokenMint: string;
  tokenSymbol: string | null;
  tokenName: string | null;
  amount: { toString(): string } | number | null;
  decimals: number | null;
  uiAmount: { toString(): string } | number | null;
  priceUsd: { toString(): string } | number | null;
  valueUsd: { toString(): string } | number | null;
  lastUpdatedAt: Date;
  createdAt: Date;
  updatedAt: Date;
};

function toNumber(value: { toString(): string } | number | null | undefined) {
  if (value === null || value === undefined) return null;
  return Number(value.toString());
}

export function mapWalletBalance(row: WalletBalanceRecord) {
  return {
    id: row.id,
    walletId: row.walletId,
    tokenMint: row.tokenMint,
    tokenSymbol: row.tokenSymbol,
    tokenName: row.tokenName,
    amount: toNumber(row.amount),
    decimals: row.decimals,
    uiAmount: toNumber(row.uiAmount),
    priceUsd: toNumber(row.priceUsd),
    valueUsd: toNumber(row.valueUsd),
    lastUpdatedAt: row.lastUpdatedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}

export const walletBalanceRepository = {
  async upsert(input: {
    walletId: string;
    tokenMint: string;
    tokenSymbol?: string | null;
    tokenName?: string | null;
    amount?: number | null;
    decimals?: number | null;
    uiAmount?: number | null;
    priceUsd?: number | null;
    valueUsd?: number | null;
  }) {
    await prisma.$executeRaw`
      INSERT INTO wallet_token_balances (wallet_id, token_mint, token_symbol, token_name, amount, decimals, ui_amount, price_usd, value_usd, last_updated_at)
      VALUES (${input.walletId}::uuid, ${input.tokenMint}, ${input.tokenSymbol ?? null}, ${input.tokenName ?? null}, ${input.amount ?? null}, ${input.decimals ?? null}, ${input.uiAmount ?? null}, ${input.priceUsd ?? null}, ${input.valueUsd ?? null}, now())
      ON CONFLICT (wallet_id, token_mint) DO UPDATE SET
        token_symbol = COALESCE(EXCLUDED.token_symbol, wallet_token_balances.token_symbol),
        token_name = COALESCE(EXCLUDED.token_name, wallet_token_balances.token_name),
        amount = EXCLUDED.amount,
        decimals = EXCLUDED.decimals,
        ui_amount = EXCLUDED.ui_amount,
        price_usd = EXCLUDED.price_usd,
        value_usd = EXCLUDED.value_usd,
        last_updated_at = now(),
        updated_at = now()
    `;
  },

  async list(walletId: string) {
    return prisma.$queryRaw<WalletBalanceRecord[]>`
      SELECT
        id, wallet_id AS "walletId", token_mint AS "tokenMint", token_symbol AS "tokenSymbol",
        token_name AS "tokenName", amount, decimals, ui_amount AS "uiAmount", price_usd AS "priceUsd",
        value_usd AS "valueUsd", last_updated_at AS "lastUpdatedAt", created_at AS "createdAt", updated_at AS "updatedAt"
      FROM wallet_token_balances
      WHERE wallet_id = ${walletId}::uuid
      ORDER BY value_usd DESC NULLS LAST, ui_amount DESC NULLS LAST
    `;
  }
};
