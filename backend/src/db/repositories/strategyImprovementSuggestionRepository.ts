import { Prisma } from "@prisma/client";
import { prisma } from "../client.js";
import type { StrategySuggestionDraft } from "../../services/learning/types.js";

function mapRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    strategyConfigVersionId: row.strategyConfigVersionId ? String(row.strategyConfigVersionId) : null,
    suggestedConfigVersionId: row.suggestedConfigVersionId ? String(row.suggestedConfigVersionId) : null,
    suggestionType: String(row.suggestionType),
    parameterName: String(row.parameterName),
    currentValue: row.currentValue,
    suggestedValue: row.suggestedValue,
    reason: String(row.reason),
    supportingData: row.supportingDataJson as Record<string, unknown>,
    affectedMetric: row.affectedMetric ? String(row.affectedMetric) : null,
    confidenceScore: Number(row.confidenceScore),
    sampleSize: Number(row.sampleSize),
    expectedImpact: row.expectedImpact ? String(row.expectedImpact) : null,
    riskLevel: String(row.riskLevel),
    status: String(row.status),
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    notes: row.notes ? String(row.notes) : null
  };
}

const selectSuggestion = `
  id, strategy_config_version_id AS "strategyConfigVersionId", suggested_config_version_id AS "suggestedConfigVersionId",
  suggestion_type AS "suggestionType", parameter_name AS "parameterName", current_value AS "currentValue",
  suggested_value AS "suggestedValue", reason, supporting_data_json AS "supportingDataJson",
  affected_metric AS "affectedMetric", confidence_score AS "confidenceScore", sample_size AS "sampleSize",
  expected_impact AS "expectedImpact", risk_level AS "riskLevel", status, created_at AS "createdAt", notes
`;

export const strategyImprovementSuggestionRepository = {
  async create(strategyConfigVersionId: string | null, draft: StrategySuggestionDraft) {
    const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      INSERT INTO strategy_improvement_suggestions (
        strategy_config_version_id, suggestion_type, parameter_name, current_value, suggested_value,
        reason, supporting_data_json, affected_metric, confidence_score, sample_size, expected_impact,
        risk_level, status
      )
      VALUES (
        ${strategyConfigVersionId ?? null}::uuid, ${draft.suggestionType}, ${draft.parameterName},
        ${draft.currentValue as Prisma.InputJsonValue}, ${draft.suggestedValue as Prisma.InputJsonValue},
        ${draft.reason}, ${draft.supportingData as Prisma.InputJsonValue}, ${draft.affectedMetric},
        ${draft.confidenceScore}, ${draft.sampleSize}, ${draft.expectedImpact}, ${draft.riskLevel}, 'DRAFT'
      )
      RETURNING ${selectSuggestion}
    `;
    return mapRow(rows[0]);
  },

  async list(status?: string, limit = 100) {
    const rows = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT ${selectSuggestion}
       FROM strategy_improvement_suggestions
       WHERE ($1::text IS NULL OR status = $1)
       ORDER BY created_at DESC
       LIMIT $2`,
      status ?? null,
      Math.min(limit, 500)
    );
    return rows.map(mapRow);
  },

  async find(id: string) {
    const rows = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT ${selectSuggestion}
       FROM strategy_improvement_suggestions
       WHERE id = $1::uuid
       LIMIT 1`,
      id
    );
    return rows[0] ? mapRow(rows[0]) : null;
  },

  async updateStatus(id: string, status: string, notes?: string | null, suggestedConfigVersionId?: string | null) {
    const rows = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `UPDATE strategy_improvement_suggestions
       SET status = $2,
           notes = COALESCE($3, notes),
           suggested_config_version_id = COALESCE($4::uuid, suggested_config_version_id),
           reviewed_at = CASE WHEN $2 IN ('APPROVED', 'REJECTED') THEN now() ELSE reviewed_at END,
           applied_at = CASE WHEN $2 = 'APPLIED' THEN now() ELSE applied_at END,
           rejected_at = CASE WHEN $2 = 'REJECTED' THEN now() ELSE rejected_at END
       WHERE id = $1::uuid
       RETURNING ${selectSuggestion}`,
      id,
      status,
      notes ?? null,
      suggestedConfigVersionId ?? null
    );
    return rows[0] ? mapRow(rows[0]) : null;
  }
};
