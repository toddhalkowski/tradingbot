import { prisma } from "../client.js";

export type WalletCandidateRecord = {
  id: string;
  address: string;
  source: string;
  sourceTokenMint: string | null;
  sourcePairAddress: string | null;
  preliminaryScore: number;
  evaluationStatus: string;
  evaluationError: string | null;
  rejectionReason: string | null;
  evaluatedSignatureCount: number;
  memeTradeCount: number;
  parserConfidenceAvg: number | null;
  lastEvaluatedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export function mapWalletCandidate(row: WalletCandidateRecord) {
  return {
    ...row,
    lastEvaluatedAt: row.lastEvaluatedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}

export const walletCandidateRepository = {
  async list(limit = 100) {
    return prisma.$queryRaw<WalletCandidateRecord[]>`
      SELECT
        id,
        address,
        source,
        source_token_mint AS "sourceTokenMint",
        source_pair_address AS "sourcePairAddress",
        preliminary_score AS "preliminaryScore",
        evaluation_status AS "evaluationStatus",
        evaluation_error AS "evaluationError",
        rejection_reason AS "rejectionReason",
        evaluated_signature_count AS "evaluatedSignatureCount",
        meme_trade_count AS "memeTradeCount",
        parser_confidence_avg AS "parserConfidenceAvg",
        last_evaluated_at AS "lastEvaluatedAt",
        created_at AS "createdAt",
        updated_at AS "updatedAt"
      FROM wallet_candidates
      ORDER BY preliminary_score DESC, created_at DESC
      LIMIT ${limit}
    `;
  },

  async create(input: { address: string; source?: string; sourceTokenMint?: string | null; sourcePairAddress?: string | null }) {
    const rows = await prisma.$queryRaw<WalletCandidateRecord[]>`
      INSERT INTO wallet_candidates (address, source, source_token_mint, source_pair_address)
      VALUES (${input.address}, ${input.source ?? "manual"}, ${input.sourceTokenMint ?? null}, ${input.sourcePairAddress ?? null})
      ON CONFLICT (address) DO UPDATE SET
        source = COALESCE(EXCLUDED.source, wallet_candidates.source),
        source_token_mint = COALESCE(EXCLUDED.source_token_mint, wallet_candidates.source_token_mint),
        source_pair_address = COALESCE(EXCLUDED.source_pair_address, wallet_candidates.source_pair_address),
        updated_at = now()
      RETURNING
        id,
        address,
        source,
        source_token_mint AS "sourceTokenMint",
        source_pair_address AS "sourcePairAddress",
        preliminary_score AS "preliminaryScore",
        evaluation_status AS "evaluationStatus",
        evaluation_error AS "evaluationError",
        rejection_reason AS "rejectionReason",
        evaluated_signature_count AS "evaluatedSignatureCount",
        meme_trade_count AS "memeTradeCount",
        parser_confidence_avg AS "parserConfidenceAvg",
        last_evaluated_at AS "lastEvaluatedAt",
        created_at AS "createdAt",
        updated_at AS "updatedAt"
    `;
    return rows[0];
  },

  async updateEvaluation(address: string, input: {
    preliminaryScore: number;
    evaluationStatus: string;
    evaluationError?: string | null;
    rejectionReason?: string | null;
    evaluatedSignatureCount: number;
    memeTradeCount: number;
    parserConfidenceAvg?: number | null;
  }) {
    await prisma.$executeRaw`
      UPDATE wallet_candidates
      SET preliminary_score = ${input.preliminaryScore},
        evaluation_status = ${input.evaluationStatus},
        evaluation_error = ${input.evaluationError ?? null},
        rejection_reason = ${input.rejectionReason ?? null},
        evaluated_signature_count = ${input.evaluatedSignatureCount},
        meme_trade_count = ${input.memeTradeCount},
        parser_confidence_avg = ${input.parserConfidenceAvg ?? null},
        last_evaluated_at = now(),
        updated_at = now()
      WHERE address = ${address}
    `;
  },

  async counts() {
    const rows = await prisma.$queryRaw<Array<{
      candidateWalletCount: number;
      qualifiedCandidateCount: number;
      needsMoreDataCandidateCount: number;
      rejectedCandidateCount: number;
    }>>`
      SELECT
        COUNT(*)::int AS "candidateWalletCount",
        COUNT(*) FILTER (WHERE evaluation_status = 'QUALIFIED')::int AS "qualifiedCandidateCount",
        COUNT(*) FILTER (WHERE evaluation_status = 'NEEDS_MORE_DATA')::int AS "needsMoreDataCandidateCount",
        COUNT(*) FILTER (WHERE evaluation_status = 'REJECTED')::int AS "rejectedCandidateCount"
      FROM wallet_candidates
    `;
    return rows[0] ?? {
      candidateWalletCount: 0,
      qualifiedCandidateCount: 0,
      needsMoreDataCandidateCount: 0,
      rejectedCandidateCount: 0
    };
  }
};
