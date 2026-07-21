import { prisma } from "../client.js";

export const walletTrackingErrorRepository = {
  async create(input: {
    walletId?: string;
    address?: string;
    signature?: string;
    source: string;
    errorCode?: string;
    errorMessage: string;
    rawErrorJson?: unknown;
  }) {
    await prisma.$executeRaw`
      INSERT INTO wallet_tracking_errors (wallet_id, address, signature, source, error_code, error_message, raw_error_json)
      VALUES (
        ${input.walletId ?? null}::uuid, ${input.address ?? null}, ${input.signature ?? null}, ${input.source},
        ${input.errorCode ?? null}, ${input.errorMessage}, ${input.rawErrorJson ? JSON.stringify(input.rawErrorJson) : null}::jsonb
      )
    `;
  }
};
