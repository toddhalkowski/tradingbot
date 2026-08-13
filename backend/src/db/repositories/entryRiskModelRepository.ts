import { Prisma } from "@prisma/client";
import { prisma } from "../client.js";

export type EntryRiskTrainingRow = {
  paperPositionId: string;
  createdAt: Date;
  finalReturnPercent: unknown;
  outcomeLabel: string;
  maxGainPercent: unknown;
  maxDrawdownPercent: unknown;
  executionCostPercent: unknown;
  realizedPnlUsd: unknown;
  initialPositionSizeUsd: unknown;
  realisticExitability: unknown;
  featuresJson: Record<string, unknown>;
};

export function jsonbStringArray(values: string[]) {
  return JSON.stringify(values);
}

export const entryRiskModelRepository = {
  trainingRows(strategyConfigVersionId: string) {
    return prisma.$queryRaw<EntryRiskTrainingRow[]>`
      SELECT
        o.paper_position_id AS "paperPositionId",
        o.created_at AS "createdAt",
        o.final_return_percent AS "finalReturnPercent",
        o.outcome_label AS "outcomeLabel",
        o.max_gain_percent AS "maxGainPercent",
        o.max_drawdown_percent AS "maxDrawdownPercent",
        COALESCE((
          SELECT SUM(COALESCE(f.fee_usd, 0) + COALESCE(f.network_fee_usd, 0) + COALESCE(f.routing_fee_usd, 0))
            / NULLIF(MAX(p.initial_position_size_usd), 0) * 100
          FROM paper_positions p
          JOIN paper_fills f ON f.paper_position_id = p.id
          WHERE p.id = o.paper_position_id
        ), 0) AS "executionCostPercent",
        p.realized_pnl_usd AS "realizedPnlUsd",
        p.initial_position_size_usd AS "initialPositionSizeUsd",
        CASE
          WHEN o.did_liquidity_collapse THEN false
          WHEN EXISTS (SELECT 1 FROM paper_fills sf
            WHERE sf.paper_position_id=o.paper_position_id AND sf.side='SELL' AND sf.fill_ratio < 0.9) THEN false
          WHEN EXISTS (SELECT 1 FROM paper_fills sf
            WHERE sf.paper_position_id=o.paper_position_id AND sf.side='SELL') THEN true
          ELSE NULL
        END AS "realisticExitability",
        s.features_json AS "featuresJson"
      FROM trade_outcomes o
      JOIN paper_positions p ON p.id=o.paper_position_id
      JOIN trade_feature_snapshots s
        ON s.paper_position_id = o.paper_position_id AND s.snapshot_type = 'ENTRY'
      WHERE o.strategy_config_version_id = ${strategyConfigVersionId}::uuid
      ORDER BY o.created_at ASC, o.paper_position_id ASC
      LIMIT 1000
    `;
  },

  async save(input: {
    strategyConfigVersionId: string;
    modelName: string;
    role: string;
    status: string;
    featureNames: string[];
    coefficients: Record<string, unknown>;
    calibration: Record<string, unknown>;
    trainingStartAt: Date | null;
    trainingEndAt: Date | null;
    trainingCount: number;
    calibrationCount: number;
    validationCount: number;
    validationMetrics: Record<string, unknown>;
    explanation: Record<string, unknown>;
    predictions: Array<{
      paperPositionId: string;
      partition: string;
      predictedRisk: number;
      actualRisk: boolean;
      explanation: Record<string, unknown>;
    }>;
    strategyHash?: string | null;
    datasetHash?: string | null;
    featureSchemaVersion?: string | null;
  }) {
    return prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ id: string }>>`
        INSERT INTO entry_risk_models (
          strategy_config_version_id, model_name, role, status, feature_names_json,
          coefficients_json, calibration_json, training_start_at, training_end_at,
          training_count, calibration_count, validation_count, validation_metrics_json,
          explanation_json, strategy_hash, dataset_hash, feature_schema_version
        ) VALUES (
          ${input.strategyConfigVersionId}::uuid, ${input.modelName}, ${input.role}, ${input.status},
          ${jsonbStringArray(input.featureNames)}::jsonb, ${input.coefficients as Prisma.InputJsonValue},
          ${input.calibration as Prisma.InputJsonValue}, ${input.trainingStartAt}, ${input.trainingEndAt},
          ${input.trainingCount}, ${input.calibrationCount}, ${input.validationCount},
          ${input.validationMetrics as Prisma.InputJsonValue}, ${input.explanation as Prisma.InputJsonValue},
          ${input.strategyHash ?? null}, ${input.datasetHash ?? null}, ${input.featureSchemaVersion ?? null}
        )
        RETURNING id
      `;
      const modelId = rows[0].id;
      for (const prediction of input.predictions) {
        await tx.$executeRaw`
          INSERT INTO entry_risk_model_predictions (
            model_id, paper_position_id, dataset_partition, predicted_risk,
            actual_risk, explanation_json
          ) VALUES (
            ${modelId}::uuid, ${prediction.paperPositionId}::uuid, ${prediction.partition},
            ${prediction.predictedRisk}, ${prediction.actualRisk},
            ${prediction.explanation as Prisma.InputJsonValue}
          )
        `;
      }
      return modelId;
    });
  },

  async latest(strategyConfigVersionId: string, limit = 10) {
    return prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT id, model_name AS "modelName", role, status,
        training_count AS "trainingCount", calibration_count AS "calibrationCount",
        validation_count AS "validationCount", validation_metrics_json AS "validationMetrics",
        explanation_json AS explanation, strategy_hash AS "strategyHash",
        dataset_hash AS "datasetHash", feature_schema_version AS "featureSchemaVersion",
        created_at AS "createdAt"
      FROM entry_risk_models
      WHERE strategy_config_version_id = ${strategyConfigVersionId}::uuid
      ORDER BY created_at DESC
      LIMIT ${limit}
    `;
  }
};
