import { prisma } from "../client.js";

export const strategyLearningRunRepository = {
  async start(strategyConfigVersionId: string | null, windowName = "all") {
    const rows = await prisma.$queryRaw<Array<{ id: string }>>`
      INSERT INTO strategy_learning_runs (strategy_config_version_id, window_name, status)
      VALUES (${strategyConfigVersionId ?? null}::uuid, ${windowName}, 'running')
      RETURNING id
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
          notes = ${input.notes ?? null}
      WHERE id = ${input.id}::uuid
      RETURNING id, started_at AS "startedAt", finished_at AS "finishedAt", status,
        analyzed_trade_count AS "analyzedTradeCount", generated_suggestion_count AS "generatedSuggestionCount"
    `;
    return rows[0] ?? null;
  },

  async latest() {
    const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT id, started_at AS "startedAt", finished_at AS "finishedAt", status,
        analyzed_trade_count AS "analyzedTradeCount", generated_suggestion_count AS "generatedSuggestionCount",
        notes
      FROM strategy_learning_runs
      ORDER BY started_at DESC
      LIMIT 1
    `;
    return rows[0] ?? null;
  }
};
