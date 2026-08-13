import { prisma } from "../client.js";

function n(value: unknown) {
  if (value === null || value === undefined) return 0;
  return Number((value as { toString?: () => string }).toString ? (value as { toString: () => string }).toString() : value);
}

function mapRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    walletId: row.walletId ? String(row.walletId) : null,
    walletAddress: String(row.walletAddress),
    strategyConfigVersionId: row.strategyConfigVersionId ? String(row.strategyConfigVersionId) : null,
    signalsContributed: n(row.signalsContributed),
    paperTradesInfluenced: n(row.paperTradesInfluenced),
    winRate: n(row.winRate),
    averageReturnPercent: n(row.averageReturnPercent),
    averageMaxGainPercent: n(row.averageMaxGainPercent),
    averageDrawdownPercent: n(row.averageDrawdownPercent),
    falsePositiveCount: n(row.falsePositiveCount),
    stopLossCount: n(row.stopLossCount),
    reliabilityScore: n(row.reliabilityScore),
    influenceScore: n(row.influenceScore),
    evidenceVersion: String(row.evidenceVersion ?? "legacy-token-overlap-v1"),
    auditOnly: Boolean(row.auditOnly ?? true),
    uniqueSignalCount: n(row.uniqueSignalCount),
    matchedEntryCount: n(row.matchedEntryCount),
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt)
  };
}

const selectWallet = `
  id, wallet_id AS "walletId", wallet_address AS "walletAddress", strategy_config_version_id AS "strategyConfigVersionId",
  signals_contributed AS "signalsContributed", paper_trades_influenced AS "paperTradesInfluenced",
  win_rate AS "winRate", average_return_percent AS "averageReturnPercent",
  average_max_gain_percent AS "averageMaxGainPercent", average_drawdown_percent AS "averageDrawdownPercent",
  false_positive_count AS "falsePositiveCount", stop_loss_count AS "stopLossCount",
  reliability_score AS "reliabilityScore", influence_score AS "influenceScore",
  evidence_version AS "evidenceVersion", audit_only AS "auditOnly",
  unique_signal_count AS "uniqueSignalCount", matched_entry_count AS "matchedEntryCount", updated_at AS "updatedAt"
`;

export const walletSignalPerformanceRepository = {
  async upsert(input: {
    walletId?: string | null;
    walletAddress: string;
    strategyConfigVersionId?: string | null;
    signalsContributed: number;
    paperTradesInfluenced: number;
    winRate: number;
    averageReturnPercent: number;
    averageMaxGainPercent: number;
    averageDrawdownPercent: number;
    falsePositiveCount: number;
    stopLossCount: number;
    reliabilityScore: number;
    influenceScore: number;
    evidenceVersion?: string;
    auditOnly?: boolean;
    uniqueSignalCount?: number;
    matchedEntryCount?: number;
  }) {
    const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      INSERT INTO wallet_signal_performance (
        wallet_id, wallet_address, strategy_config_version_id, signals_contributed, paper_trades_influenced,
        win_rate, average_return_percent, average_max_gain_percent, average_drawdown_percent,
        false_positive_count, stop_loss_count, reliability_score, influence_score, evidence_version,
        audit_only, unique_signal_count, matched_entry_count, last_updated_at
      )
      VALUES (
        ${input.walletId ?? null}::uuid, ${input.walletAddress}, ${input.strategyConfigVersionId ?? null}::uuid,
        ${input.signalsContributed}, ${input.paperTradesInfluenced}, ${input.winRate},
        ${input.averageReturnPercent}, ${input.averageMaxGainPercent}, ${input.averageDrawdownPercent},
        ${input.falsePositiveCount}, ${input.stopLossCount}, ${input.reliabilityScore}, ${input.influenceScore},
        ${input.evidenceVersion ?? "prospective-wallet-edge-v1"}, ${input.auditOnly ?? false},
        ${input.uniqueSignalCount ?? input.signalsContributed}, ${input.matchedEntryCount ?? input.paperTradesInfluenced}, now()
      )
      ON CONFLICT (wallet_address, strategy_config_version_id) DO UPDATE SET
        signals_contributed = EXCLUDED.signals_contributed,
        paper_trades_influenced = EXCLUDED.paper_trades_influenced,
        win_rate = EXCLUDED.win_rate,
        average_return_percent = EXCLUDED.average_return_percent,
        average_max_gain_percent = EXCLUDED.average_max_gain_percent,
        average_drawdown_percent = EXCLUDED.average_drawdown_percent,
        false_positive_count = EXCLUDED.false_positive_count,
        stop_loss_count = EXCLUDED.stop_loss_count,
        reliability_score = EXCLUDED.reliability_score,
        influence_score = EXCLUDED.influence_score,
        evidence_version = EXCLUDED.evidence_version,
        audit_only = EXCLUDED.audit_only,
        unique_signal_count = EXCLUDED.unique_signal_count,
        matched_entry_count = EXCLUDED.matched_entry_count,
        last_updated_at = now(),
        updated_at = now()
      RETURNING ${selectWallet}
    `;
    return mapRow(rows[0]);
  },

  async list(limit = 100, strategyConfigVersionId?: string) {
    const rows = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT ${selectWallet}
       FROM wallet_signal_performance
       WHERE ($2::uuid IS NULL OR strategy_config_version_id = $2::uuid)
       ORDER BY reliability_score DESC, paper_trades_influenced DESC
       LIMIT $1`,
      Math.min(limit, 500),
      strategyConfigVersionId ?? null
    );
    return rows.map(mapRow);
  }
};
