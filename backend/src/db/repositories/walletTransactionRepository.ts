import { prisma } from "../client.js";

export type WalletTransactionRecord = {
  id: string;
  walletId: string;
  signature: string;
  slot: bigint | number | null;
  blockTime: Date | null;
  feeLamports: bigint | number | null;
  status: string;
  rawTransactionJson: unknown;
  createdAt: Date;
};

function bigintToNumber(value: bigint | number | null | undefined) {
  if (value === null || value === undefined) return null;
  return Number(value);
}

function compactRawTransaction(value: unknown) {
  const transaction = value && typeof value === "object"
    ? value as Record<string, unknown>
    : {};
  const meta = transaction.meta && typeof transaction.meta === "object"
    ? transaction.meta as Record<string, unknown>
    : {};

  // Parsed wallet_events are the durable learning record. Keeping only this
  // audit summary prevents large RPC account/balance arrays filling the DB.
  return {
    archivedAfterParse: true,
    slot: transaction.slot ?? null,
    blockTime: transaction.blockTime ?? null,
    version: transaction.version ?? null,
    feeLamports: meta.fee ?? null,
    transactionError: meta.err ?? null
  };
}

export function mapWalletTransaction(row: WalletTransactionRecord) {
  return {
    id: row.id,
    walletId: row.walletId,
    signature: row.signature,
    slot: bigintToNumber(row.slot),
    blockTime: row.blockTime?.toISOString() ?? null,
    feeLamports: bigintToNumber(row.feeLamports),
    status: row.status,
    rawTransactionJson: row.rawTransactionJson,
    createdAt: row.createdAt.toISOString()
  };
}

export const walletTransactionRepository = {
  async exists(signature: string) {
    const rows = await prisma.$queryRaw<Array<{ exists: boolean }>>`
      SELECT EXISTS(SELECT 1 FROM wallet_transactions WHERE signature = ${signature}) AS "exists"
    `;
    return rows[0]?.exists ?? false;
  },

  async upsert(input: {
    walletId: string;
    signature: string;
    slot?: number;
    blockTime?: Date;
    feeLamports?: number;
    status: string;
    rawTransactionJson: unknown;
  }) {
    const rows = await prisma.$queryRaw<WalletTransactionRecord[]>`
      INSERT INTO wallet_transactions (wallet_id, signature, slot, block_time, fee_lamports, status, raw_transaction_json)
      VALUES (${input.walletId}::uuid, ${input.signature}, ${input.slot ?? null}, ${input.blockTime ?? null}, ${input.feeLamports ?? null}, ${input.status}, ${JSON.stringify(compactRawTransaction(input.rawTransactionJson))}::jsonb)
      ON CONFLICT (signature) DO UPDATE SET
        status = EXCLUDED.status,
        raw_transaction_json = EXCLUDED.raw_transaction_json
      RETURNING
        id, wallet_id AS "walletId", signature, slot, block_time AS "blockTime", fee_lamports AS "feeLamports",
        status, raw_transaction_json AS "rawTransactionJson", created_at AS "createdAt"
    `;
    return rows[0];
  },

  async list(walletId: string, limit = 50) {
    return prisma.$queryRaw<WalletTransactionRecord[]>`
      SELECT
        id, wallet_id AS "walletId", signature, slot, block_time AS "blockTime", fee_lamports AS "feeLamports",
        status, raw_transaction_json AS "rawTransactionJson", created_at AS "createdAt"
      FROM wallet_transactions
      WHERE wallet_id = ${walletId}::uuid
      ORDER BY block_time DESC NULLS LAST, created_at DESC
      LIMIT ${limit}
    `;
  }
};
