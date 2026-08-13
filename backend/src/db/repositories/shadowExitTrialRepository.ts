import { Prisma } from "@prisma/client";
import { prisma } from "../client.js";

type TrialRow = {
  id: string;
  paperPositionId: string;
  strategyConfigVersionId: string | null;
  strategyName: string;
  status: string;
  triggeredAt: Date | null;
  triggerPriceUsd: { toString(): string } | null;
  triggerReturnPercent: { toString(): string } | null;
  hypotheticalSellPercent: { toString(): string };
  triggerReason: string | null;
  activeFinalReturnPercent: { toString(): string } | null;
  shadowFinalReturnPercent: { toString(): string } | null;
  improvementPercent: { toString(): string } | null;
  entryRegime: string;
  activeExecutionCostPercent: { toString(): string };
  shadowExecutionCostPercent: { toString(): string };
  shadowMaxDrawdownPercent: { toString(): string } | null;
  activeNetReturnPercent: { toString(): string } | null;
  shadowNetReturnPercent: { toString(): string } | null;
  replaySnapshotCount: number;
  replayVersion: string | null;
  completedAt: Date | null;
  metadataJson: unknown;
};

const selectTrial = `
  id, paper_position_id AS "paperPositionId",
  strategy_config_version_id AS "strategyConfigVersionId",
  strategy_name AS "strategyName", status,
  triggered_at AS "triggeredAt", trigger_price_usd AS "triggerPriceUsd",
  trigger_return_percent AS "triggerReturnPercent",
  hypothetical_sell_percent AS "hypotheticalSellPercent", trigger_reason AS "triggerReason",
  active_final_return_percent AS "activeFinalReturnPercent",
  shadow_final_return_percent AS "shadowFinalReturnPercent",
  improvement_percent AS "improvementPercent", completed_at AS "completedAt",
  entry_regime AS "entryRegime",
  active_execution_cost_percent AS "activeExecutionCostPercent",
  shadow_execution_cost_percent AS "shadowExecutionCostPercent",
  shadow_max_drawdown_percent AS "shadowMaxDrawdownPercent",
  active_net_return_percent AS "activeNetReturnPercent",
  shadow_net_return_percent AS "shadowNetReturnPercent",
  replay_snapshot_count AS "replaySnapshotCount", replay_version AS "replayVersion",
  metadata_json AS "metadataJson"
`;

function numberValue(value: { toString(): string } | null) {
  return value === null ? null : Number(value.toString());
}

function mapTrial(row: TrialRow) {
  return {
    id: row.id,
    paperPositionId: row.paperPositionId,
    strategyConfigVersionId: row.strategyConfigVersionId,
    strategyName: row.strategyName,
    status: row.status,
    triggeredAt: row.triggeredAt?.toISOString() ?? null,
    triggerPriceUsd: numberValue(row.triggerPriceUsd),
    triggerReturnPercent: numberValue(row.triggerReturnPercent),
    hypotheticalSellPercent: numberValue(row.hypotheticalSellPercent) ?? 100,
    triggerReason: row.triggerReason,
    activeFinalReturnPercent: numberValue(row.activeFinalReturnPercent),
    shadowFinalReturnPercent: numberValue(row.shadowFinalReturnPercent),
    improvementPercent: numberValue(row.improvementPercent),
    entryRegime: row.entryRegime,
    activeExecutionCostPercent: numberValue(row.activeExecutionCostPercent) ?? 0,
    shadowExecutionCostPercent: numberValue(row.shadowExecutionCostPercent) ?? 0,
    shadowMaxDrawdownPercent: numberValue(row.shadowMaxDrawdownPercent),
    activeNetReturnPercent: numberValue(row.activeNetReturnPercent),
    shadowNetReturnPercent: numberValue(row.shadowNetReturnPercent),
    replaySnapshotCount: row.replaySnapshotCount,
    replayVersion: row.replayVersion,
    completedAt: row.completedAt?.toISOString() ?? null,
    metadataJson: row.metadataJson
  };
}

export const shadowExitTrialRepository = {
  async positionsNeedingReplay(strategyConfigVersionId: string, expectedStrategyCount: number, limit = 200) {
    const rows = await prisma.$queryRaw<Array<{
      paperPositionId: string;
      activeFinalReturnPercent: { toString(): string };
    }>>`
      SELECT o.paper_position_id AS "paperPositionId",
        o.final_return_percent AS "activeFinalReturnPercent"
      FROM trade_outcomes o
      WHERE o.strategy_config_version_id = ${strategyConfigVersionId}::uuid
        AND (
          SELECT COUNT(*)
          FROM shadow_exit_trials s
          WHERE s.paper_position_id = o.paper_position_id
            AND s.status = 'COMPLETED'
            AND s.replay_version = 'canonical-position-timeline-v6-v5-tp1-profit-floor'
        ) < ${expectedStrategyCount}
      ORDER BY o.created_at ASC
      LIMIT ${Math.min(limit, 1_000)}
    `;
    return rows.map((row) => ({
      paperPositionId: row.paperPositionId,
      activeFinalReturnPercent: Number(row.activeFinalReturnPercent.toString())
    }));
  },

  async replayContext(paperPositionId: string) {
    const rows = await prisma.$queryRaw<Array<{
      entryPriceUsd: { toString(): string };
      entryLiquidityUsd: { toString(): string } | null;
      positionSizeUsd: { toString(): string };
      entryRegime: string;
      entryExecutionCostPercent: { toString(): string };
      actualExecutionCostPercent: { toString(): string };
      openedAt: Date | null;
      timeline: Array<{
        observedAt: string;
        marketSnapshot: Record<string, unknown>;
        participantContext: Record<string, unknown>;
      }>;
    }>>`
      SELECT COALESCE(p.average_entry_price_usd, p.entry_price_usd) AS "entryPriceUsd",
        p.opened_at AS "openedAt",
        p.entry_liquidity_usd AS "entryLiquidityUsd",
        COALESCE(p.initial_position_size_usd, p.notional_usd) AS "positionSizeUsd",
        concat_ws(':',
          COALESCE(f.market_features_json->>'solMarketRegime', 'UNKNOWN'),
          COALESCE(f.market_features_json->>'memeMarketRegime', 'UNKNOWN'),
          COALESCE(
            f.market_features_json->>'rollingRegime',
            f.market_features_json->>'marketRegime',
            f.market_features_json#>>'{marketRegime,regime}',
            f.features_json->>'rollingRegime',
            'UNKNOWN'
          )
        ) AS "entryRegime",
        COALESCE((
          SELECT SUM(pf.fee_usd + pf.network_fee_usd + pf.routing_fee_usd)
            / NULLIF(p.initial_position_size_usd, 0) * 100
          FROM paper_fills pf
          WHERE pf.paper_position_id = p.id AND pf.side = 'BUY'
        ), 0) AS "entryExecutionCostPercent",
        COALESCE((
          SELECT SUM(pf.fee_usd + pf.network_fee_usd + pf.routing_fee_usd)
            / NULLIF(p.initial_position_size_usd, 0) * 100
          FROM paper_fills pf
          WHERE pf.paper_position_id = p.id
        ), 0) AS "actualExecutionCostPercent",
        COALESCE((
          SELECT jsonb_agg(jsonb_build_object(
            'observedAt', t.observed_at,
            'marketSnapshot', t.market_snapshot_json,
            'participantContext', t.participant_context_json
          ) ORDER BY t.sequence_number)
          FROM position_market_timeline t
          WHERE t.paper_position_id = p.id
        ), '[]'::jsonb) AS timeline
      FROM paper_positions p
      LEFT JOIN trade_feature_snapshots f
        ON f.paper_position_id = p.id AND f.snapshot_type = 'ENTRY'
      WHERE p.id = ${paperPositionId}::uuid
      LIMIT 1
    `;
    const row = rows[0];
    if (!row) return null;
    return {
      entryPriceUsd: Number(row.entryPriceUsd.toString()),
      entryLiquidityUsd: row.entryLiquidityUsd === null ? null : Number(row.entryLiquidityUsd.toString()),
      positionSizeUsd: Number(row.positionSizeUsd.toString()),
      entryRegime: row.entryRegime,
      entryExecutionCostPercent: Number(row.entryExecutionCostPercent.toString()),
      actualExecutionCostPercent: Number(row.actualExecutionCostPercent.toString()),
      openedAt: row.openedAt?.toISOString() ?? null,
      timeline: row.timeline
    };
  },

  async completeReplay(input: {
    paperPositionId: string;
    strategyName: string;
    entryRegime: string;
    activeNetReturnPercent: number;
    activeExecutionCostPercent: number;
    shadowGrossReturnPercent: number;
    shadowNetReturnPercent: number;
    shadowExecutionCostPercent: number;
    shadowMaxDrawdownPercent: number;
    replaySnapshotCount: number;
    replayVersion: string;
    triggeredAt: string | null;
    triggerReason: string | null;
  }) {
    return prisma.$executeRaw`
      UPDATE shadow_exit_trials SET
        status = 'COMPLETED', entry_regime = ${input.entryRegime},
        active_final_return_percent = ${input.activeNetReturnPercent},
        shadow_final_return_percent = ${input.shadowGrossReturnPercent},
        active_execution_cost_percent = ${input.activeExecutionCostPercent},
        shadow_execution_cost_percent = ${input.shadowExecutionCostPercent},
        shadow_max_drawdown_percent = ${input.shadowMaxDrawdownPercent},
        active_net_return_percent = ${input.activeNetReturnPercent},
        shadow_net_return_percent = ${input.shadowNetReturnPercent},
        improvement_percent = ${input.shadowNetReturnPercent - input.activeNetReturnPercent},
        replay_snapshot_count = ${input.replaySnapshotCount},
        replay_version = ${input.replayVersion},
        triggered_at = COALESCE(${input.triggeredAt}::timestamptz, triggered_at),
        trigger_reason = COALESCE(${input.triggerReason}, trigger_reason),
        completed_at = now(), updated_at = now()
      WHERE paper_position_id = ${input.paperPositionId}::uuid
        AND strategy_name = ${input.strategyName}
    `;
  },

  async trigger(input: {
    paperPositionId: string;
    strategyName: string;
    triggerPriceUsd: number;
    triggerReturnPercent: number;
    hypotheticalSellPercent: number;
    triggerReason: string;
    metadataJson?: Record<string, unknown>;
  }) {
    const rows = await prisma.$queryRaw<TrialRow[]>`
      INSERT INTO shadow_exit_trials (
        paper_position_id, strategy_config_version_id, strategy_name, status, triggered_at, trigger_price_usd,
        trigger_return_percent, hypothetical_sell_percent, trigger_reason, metadata_json
      )
      VALUES (
        ${input.paperPositionId}::uuid,
        (
          SELECT strategy_config_version_id FROM trade_feature_snapshots
          WHERE paper_position_id = ${input.paperPositionId}::uuid AND snapshot_type = 'ENTRY'
          ORDER BY created_at ASC LIMIT 1
        ),
        ${input.strategyName}, 'TRIGGERED', now(),
        ${input.triggerPriceUsd}, ${input.triggerReturnPercent}, ${input.hypotheticalSellPercent},
        ${input.triggerReason}, ${(input.metadataJson ?? {}) as Prisma.InputJsonValue}
      )
      ON CONFLICT (paper_position_id, strategy_name) DO NOTHING
      RETURNING ${Prisma.raw(selectTrial)}
    `;
    return rows[0] ? mapTrial(rows[0]) : null;
  },

  async finalizePosition(input: {
    paperPositionId: string;
    activeFinalReturnPercent: number;
    strategies: Array<{ name: string; hypotheticalSellPercent: number }>;
  }) {
    for (const strategy of input.strategies) {
      await prisma.$executeRaw`
        INSERT INTO shadow_exit_trials (
          paper_position_id, strategy_config_version_id, strategy_name, status, hypothetical_sell_percent,
          active_final_return_percent, shadow_final_return_percent, improvement_percent, completed_at
        )
        VALUES (
          ${input.paperPositionId}::uuid,
          (
            SELECT strategy_config_version_id FROM trade_feature_snapshots
            WHERE paper_position_id = ${input.paperPositionId}::uuid AND snapshot_type = 'ENTRY'
            ORDER BY created_at ASC LIMIT 1
          ),
          ${strategy.name}, 'COMPLETED', ${strategy.hypotheticalSellPercent},
          ${input.activeFinalReturnPercent}, ${input.activeFinalReturnPercent}, 0, now()
        )
        ON CONFLICT (paper_position_id, strategy_name) DO UPDATE SET
          status = 'COMPLETED',
          active_final_return_percent = EXCLUDED.active_final_return_percent,
          shadow_final_return_percent =
            CASE
              WHEN shadow_exit_trials.trigger_return_percent IS NULL THEN EXCLUDED.active_final_return_percent
              WHEN shadow_exit_trials.hypothetical_sell_percent >= 100
                THEN shadow_exit_trials.trigger_return_percent - 3
              ELSE
                ((shadow_exit_trials.trigger_return_percent - 3) * shadow_exit_trials.hypothetical_sell_percent / 100)
                + (EXCLUDED.active_final_return_percent * (100 - shadow_exit_trials.hypothetical_sell_percent) / 100)
            END,
          improvement_percent =
            CASE
              WHEN shadow_exit_trials.trigger_return_percent IS NULL THEN 0
              WHEN shadow_exit_trials.hypothetical_sell_percent >= 100
                THEN (shadow_exit_trials.trigger_return_percent - 3) - EXCLUDED.active_final_return_percent
              ELSE
                (
                  ((shadow_exit_trials.trigger_return_percent - 3) * shadow_exit_trials.hypothetical_sell_percent / 100)
                  + (EXCLUDED.active_final_return_percent * (100 - shadow_exit_trials.hypothetical_sell_percent) / 100)
                ) - EXCLUDED.active_final_return_percent
            END,
          completed_at = now(),
          updated_at = now()
      `;
    }
  },

  async completed(limit = 2_000, strategyConfigVersionId?: string) {
    const rows = strategyConfigVersionId
      ? await prisma.$queryRaw<TrialRow[]>(Prisma.sql`
          SELECT ${Prisma.raw(selectTrial)}
          FROM shadow_exit_trials
          WHERE status = 'COMPLETED'
            AND strategy_config_version_id = ${strategyConfigVersionId}::uuid
          ORDER BY completed_at DESC
          LIMIT ${Math.min(limit, 5_000)}
        `)
      : await prisma.$queryRaw<TrialRow[]>(Prisma.sql`
          SELECT ${Prisma.raw(selectTrial)}
          FROM shadow_exit_trials
          WHERE status = 'COMPLETED'
          ORDER BY completed_at DESC
          LIMIT ${Math.min(limit, 5_000)}
        `);
    return rows.map(mapTrial);
  }
};
