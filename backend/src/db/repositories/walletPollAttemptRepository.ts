import { prisma } from "../client.js";

export const walletPollAttemptRepository = {
  async start(input: { walletId: string; walletAddress: string; provider: string }) {
    const rows = await prisma.$queryRaw<Array<{ id: string }>>`
      INSERT INTO wallet_poll_attempts (wallet_id, wallet_address, provider)
      VALUES (${input.walletId}::uuid, ${input.walletAddress}, ${input.provider})
      RETURNING id
    `;
    return rows[0];
  },

  async finish(input: {
    id: string;
    succeeded: boolean;
    heliusRequestFailed: boolean;
    noNewSignatures: boolean;
    signaturesRetrieved: number;
    transactionsParsed: number;
    verifiedSwaps: number;
    pagesFetched: number;
    paginationTruncated: boolean;
    cursorAdvanced: boolean;
    lastProcessedSignature?: string | null;
    parserConfidence?: number | null;
    nextPollDueAt: Date;
    errorMessage?: string | null;
  }) {
    await prisma.$executeRaw`
      UPDATE wallet_poll_attempts
      SET finished_at = now(),
        status = ${input.succeeded ? "SUCCEEDED" : "FAILED"},
        poll_succeeded = ${input.succeeded},
        helius_request_failed = ${input.heliusRequestFailed},
        no_new_signatures = ${input.noNewSignatures},
        signatures_retrieved = ${input.signaturesRetrieved},
        transactions_parsed = ${input.transactionsParsed},
        verified_swaps = ${input.verifiedSwaps},
        pages_fetched = ${input.pagesFetched},
        pagination_truncated = ${input.paginationTruncated},
        cursor_advanced = ${input.cursorAdvanced},
        last_processed_signature = ${input.lastProcessedSignature ?? null},
        parser_confidence = ${input.parserConfidence ?? null},
        next_poll_due_at = ${input.nextPollDueAt},
        error_message = ${input.errorMessage ?? null}
      WHERE id = ${input.id}::uuid
    `;
  }
};
