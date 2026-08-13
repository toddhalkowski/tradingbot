import { Prisma } from "@prisma/client";
import { prisma } from "../client.js";

export const strategyLearningRunRepository = {
  async start(strategyConfigVersionId: string | null, windowName = "all") {
    await prisma.$executeRaw`
      UPDATE strategy_learning_runs
      SET status = 'abandoned', finished_at = now(),
          notes = COALESCE(notes, 'Automatically closed after worker restart or lease turnover.')
      WHERE status = 'running' AND started_at < now() - interval '45 minutes'
    `;
    const rows = await prisma.$queryRaw<Array<{ id: string; startedAt: Date }>>`
      INSERT INTO strategy_learning_runs (strategy_config_version_id, window_name, status)
      VALUES (${strategyConfigVersionId ?? null}::uuid, ${windowName}, 'running')
      RETURNING id, started_at AS "startedAt"
    `;
    return rows[0];
  },

  async finish(input: {
    id: string;
    status: string;
    analyzedTradeCount: number;
    trainingTradeCount?: number;
    validationTradeCount?: number;
    generatedSuggestionCount?: number;
    acceptedSuggestionCount?: number;
    rejectedSuggestionCount?: number;
    notes?: string | null;
    resultJson?: Record<string, unknown> | null;
    strategyHash?: string | null;
    featureSchemaVersion?: string | null;
    datasetHash?: string | null;
  }) {
    const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      UPDATE strategy_learning_runs
      SET status = ${input.status},
          finished_at = now(),
          analyzed_trade_count = ${input.analyzedTradeCount},
          training_trade_count = ${input.trainingTradeCount ?? 0},
          validation_trade_count = ${input.validationTradeCount ?? 0},
          generated_suggestion_count = ${input.generatedSuggestionCount ?? 0},
          accepted_suggestion_count = ${input.acceptedSuggestionCount ?? 0},
          rejected_suggestion_count = ${input.rejectedSuggestionCount ?? 0},
          notes = ${input.notes ?? null},
          result_json = ${(input.resultJson ?? null) as Prisma.InputJsonValue},
          strategy_hash = ${input.strategyHash ?? null},
          feature_schema_version = ${input.featureSchemaVersion ?? null},
          dataset_hash = ${input.datasetHash ?? null}
      WHERE id = ${input.id}::uuid
      RETURNING id, started_at AS "startedAt", finished_at AS "finishedAt", status,
        analyzed_trade_count AS "analyzedTradeCount", generated_suggestion_count AS "generatedSuggestionCount",
        result_json AS "resultJson", strategy_hash AS "strategyHash",
        feature_schema_version AS "featureSchemaVersion", dataset_hash AS "datasetHash"
    `;
    return rows[0] ?? null;
  },

  async latest() {
    const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT id, started_at AS "startedAt", finished_at AS "finishedAt", status,
        analyzed_trade_count AS "analyzedTradeCount", generated_suggestion_count AS "generatedSuggestionCount",
        notes, result_json AS "resultJson", strategy_hash AS "strategyHash",
        feature_schema_version AS "featureSchemaVersion", dataset_hash AS "datasetHash"
      FROM strategy_learning_runs
      ORDER BY started_at DESC
      LIMIT 1
    `;
    return rows[0] ?? null;
  },

  async latestCompletedForStrategy(strategyConfigVersionId: string) {
    const rows = await prisma.$queryRaw<Array<{
      id: string;
      startedAt: Date;
      finishedAt: Date;
      resultJson: Record<string, unknown> | null;
      strategyHash: string | null;
      featureSchemaVersion: string | null;
      datasetHash: string | null;
    }>>`
      SELECT id, started_at AS "startedAt", finished_at AS "finishedAt",
        result_json AS "resultJson", strategy_hash AS "strategyHash",
        feature_schema_version AS "featureSchemaVersion", dataset_hash AS "datasetHash"
      FROM strategy_learning_runs
      WHERE strategy_config_version_id = ${strategyConfigVersionId}::uuid
        AND status = 'completed'
      ORDER BY started_at DESC
      LIMIT 1
    `;
    return rows[0] ?? null;
  }
};
