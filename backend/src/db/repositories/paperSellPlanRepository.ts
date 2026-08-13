import { prisma } from "../client.js";
import type { PaperTradingConfig } from "../../config/paperTradingConfig.js";
import type { V7AdaptiveExitPlan } from "../../services/paperTrading/v7AdaptiveExitPlanService.js";

function numberValue(value: unknown) {
  if (value === null || value === undefined) return 0;
  return Number((value as { toString(): string }).toString());
}

export const paperSellPlanRepository = {
  async createForPosition(positionId: string, config: PaperTradingConfig, adaptivePlan?: V7AdaptiveExitPlan) {
    await prisma.$executeRaw`
      INSERT INTO paper_sell_plan (
        paper_position_id, stop_loss_percent, emergency_stop_percent, trailing_stop_activation_percent,
        trailing_stop_distance_percent, take_profit_1_multiple, take_profit_1_sell_percent,
        take_profit_2_multiple, take_profit_2_sell_percent, take_profit_3_multiple, take_profit_3_sell_percent,
        moonbag_percent, moonbag_enabled, max_hold_minutes, exit_template_name, exit_policy_schema_version,
        exit_policy_hash, exit_selection_factors_json, exit_selection_reasons_json,
        failed_breakout_exit_percent, post_tp1_floor_percent, liquidity_deterioration_exit_percent
      )
      VALUES (
        ${positionId}::uuid, ${config.stopLossPercent}, ${config.emergencyStopPercent},
        ${config.trailingStopActivationPercent}, ${config.trailingStopDistancePercent},
        ${config.tp1Multiple}, ${config.tp1SellPercent}, ${config.tp2Multiple}, ${config.tp2SellPercent},
        ${config.tp3Multiple}, ${config.tp3SellPercent}, ${config.moonbagPercent}, ${config.moonbagEnabled},
        ${config.maxHoldMinutes}, ${adaptivePlan?.templateName ?? null}, ${adaptivePlan?.schemaVersion ?? null},
        ${adaptivePlan?.policyHash ?? null},
        ${adaptivePlan ? JSON.stringify(adaptivePlan.selectionFactors) : null}::jsonb,
        ${adaptivePlan ? JSON.stringify(adaptivePlan.selectionReasons) : null}::jsonb,
        ${adaptivePlan?.failedBreakoutExitPercent ?? null}, ${adaptivePlan?.postTp1FloorPercent ?? null},
        ${adaptivePlan?.liquidityDeteriorationExitPercent ?? null}
      )
      ON CONFLICT (paper_position_id) DO NOTHING
    `;
    return this.findForPosition(positionId);
  },

  async findForPosition(positionId: string) {
    const rows = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT id, paper_position_id AS "paperPositionId", stop_loss_percent AS "stopLossPercent",
        emergency_stop_percent AS "emergencyStopPercent", trailing_stop_active AS "trailingStopActive",
        trailing_stop_activation_percent AS "trailingStopActivationPercent",
        trailing_stop_distance_percent AS "trailingStopDistancePercent",
        take_profit_1_multiple AS "takeProfit1Multiple", take_profit_1_sell_percent AS "takeProfit1SellPercent",
        take_profit_1_hit AS "takeProfit1Hit", take_profit_1_hit_at AS "takeProfit1HitAt",
        take_profit_2_multiple AS "takeProfit2Multiple", take_profit_2_sell_percent AS "takeProfit2SellPercent",
        take_profit_2_hit AS "takeProfit2Hit", take_profit_2_hit_at AS "takeProfit2HitAt",
        take_profit_3_multiple AS "takeProfit3Multiple", take_profit_3_sell_percent AS "takeProfit3SellPercent",
        take_profit_3_hit AS "takeProfit3Hit", take_profit_3_hit_at AS "takeProfit3HitAt",
        moonbag_percent AS "moonbagPercent", moonbag_enabled AS "moonbagEnabled", max_hold_minutes AS "maxHoldMinutes",
        exit_template_name AS "exitTemplateName", exit_policy_schema_version AS "exitPolicySchemaVersion",
        exit_policy_hash AS "exitPolicyHash", exit_selection_factors_json AS "exitSelectionFactorsJson",
        exit_selection_reasons_json AS "exitSelectionReasonsJson", failed_breakout_exit_percent AS "failedBreakoutExitPercent",
        post_tp1_floor_percent AS "postTp1FloorPercent", liquidity_deterioration_exit_percent AS "liquidityDeteriorationExitPercent",
        created_at AS "createdAt", updated_at AS "updatedAt"
       FROM paper_sell_plan
       WHERE paper_position_id = $1::uuid
       LIMIT 1`,
      positionId
    );
    const row = rows[0];
    if (!row) return null;
    return {
      id: String(row.id),
      paperPositionId: String(row.paperPositionId),
      stopLossPercent: numberValue(row.stopLossPercent),
      emergencyStopPercent: numberValue(row.emergencyStopPercent),
      trailingStopActive: Boolean(row.trailingStopActive),
      trailingStopActivationPercent: numberValue(row.trailingStopActivationPercent),
      trailingStopDistancePercent: numberValue(row.trailingStopDistancePercent),
      takeProfit1Multiple: numberValue(row.takeProfit1Multiple),
      takeProfit1SellPercent: numberValue(row.takeProfit1SellPercent),
      takeProfit1Hit: Boolean(row.takeProfit1Hit),
      takeProfit1HitAt: row.takeProfit1HitAt instanceof Date ? row.takeProfit1HitAt.toISOString() : null,
      takeProfit2Multiple: numberValue(row.takeProfit2Multiple),
      takeProfit2SellPercent: numberValue(row.takeProfit2SellPercent),
      takeProfit2Hit: Boolean(row.takeProfit2Hit),
      takeProfit2HitAt: row.takeProfit2HitAt instanceof Date ? row.takeProfit2HitAt.toISOString() : null,
      takeProfit3Multiple: numberValue(row.takeProfit3Multiple),
      takeProfit3SellPercent: numberValue(row.takeProfit3SellPercent),
      takeProfit3Hit: Boolean(row.takeProfit3Hit),
      takeProfit3HitAt: row.takeProfit3HitAt instanceof Date ? row.takeProfit3HitAt.toISOString() : null,
      moonbagPercent: numberValue(row.moonbagPercent),
      moonbagEnabled: Boolean(row.moonbagEnabled),
      exitTemplateName: row.exitTemplateName ? String(row.exitTemplateName) : null,
      exitPolicySchemaVersion: row.exitPolicySchemaVersion ? String(row.exitPolicySchemaVersion) : null,
      exitPolicyHash: row.exitPolicyHash ? String(row.exitPolicyHash) : null,
      exitSelectionFactorsJson: row.exitSelectionFactorsJson ?? null,
      exitSelectionReasonsJson: row.exitSelectionReasonsJson ?? null,
      failedBreakoutExitPercent: row.failedBreakoutExitPercent == null ? null : numberValue(row.failedBreakoutExitPercent),
      postTp1FloorPercent: row.postTp1FloorPercent == null ? null : numberValue(row.postTp1FloorPercent),
      liquidityDeteriorationExitPercent: row.liquidityDeteriorationExitPercent == null ? null : numberValue(row.liquidityDeteriorationExitPercent),
      maxHoldMinutes: Number(row.maxHoldMinutes ?? 1440),
      createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : null,
      updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : null
    };
  },

  async markTakeProfitHit(positionId: string, level: 1 | 2 | 3) {
    const column = level === 1 ? "take_profit_1" : level === 2 ? "take_profit_2" : "take_profit_3";
    await prisma.$executeRawUnsafe(
      `UPDATE paper_sell_plan
       SET ${column}_hit = true, ${column}_hit_at = COALESCE(${column}_hit_at, now()), updated_at = now()
       WHERE paper_position_id = $1::uuid`,
      positionId
    );
  }
};
