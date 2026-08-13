import type { PaperTradingConfig } from "../../config/paperTradingConfig.js";
import { prisma } from "../../db/client.js";

export type PaperRiskResult = {
  passed: boolean;
  reason?: string;
};

export const paperRiskService = {
  async checkBuy(input: {
    accountId: string;
    tokenAddress: string;
    liquidityUsd: number | null;
    positionSizeUsd: number;
    cashBalanceUsd: number;
    config: PaperTradingConfig;
  }): Promise<PaperRiskResult> {
    if (!input.liquidityUsd || input.liquidityUsd < input.config.minLiquidityUsd) {
      return { passed: false, reason: `Liquidity below paper minimum: ${input.liquidityUsd ?? "N/A"}` };
    }
    if (input.positionSizeUsd > input.config.maxPositionUsd) {
      return { passed: false, reason: "Suggested paper size exceeds configured max position size." };
    }
    if (input.cashBalanceUsd < input.positionSizeUsd) {
      return { passed: false, reason: "Insufficient paper cash balance." };
    }
    const crossLane = await prisma.$queryRaw<Array<{ openCount: number; pendingCount: number }>>`
      SELECT
        (SELECT count(*)::int FROM paper_positions
          WHERE lower(token_address)=lower(${input.tokenAddress})
            AND status IN ('OPEN','PARTIALLY_CLOSED')) AS "openCount",
        (SELECT count(*)::int FROM paper_orders
          WHERE lower(token_address)=lower(${input.tokenAddress})
            AND side='BUY' AND status IN ('PENDING_EXECUTION','PENDING')) AS "pendingCount"
    `;
    if ((crossLane[0]?.openCount ?? 0) > 0) {
      return { passed: false, reason: "Token already has an open paper position in another strategy lane." };
    }
    if ((crossLane[0]?.pendingCount ?? 0) > 1) {
      return { passed: false, reason: "Another strategy lane already reserved this token for paper execution." };
    }

    const rows = await prisma.$queryRaw<Array<{ openCount: bigint; buysToday: bigint; exposure: { toString(): string } | null; realizedToday: { toString(): string } | null }>>`
      SELECT
        count(*) FILTER (WHERE status IN ('OPEN', 'PARTIALLY_CLOSED')) AS "openCount",
        (SELECT count(*) FROM paper_orders WHERE paper_account_id = ${input.accountId}::uuid AND side = 'BUY' AND status = 'FILLED' AND created_at >= CURRENT_DATE) AS "buysToday",
        COALESCE(sum(remaining_position_size_usd) FILTER (WHERE status IN ('OPEN', 'PARTIALLY_CLOSED')), 0) AS exposure,
        COALESCE(sum(realized_pnl_usd) FILTER (WHERE updated_at >= CURRENT_DATE), 0) AS "realizedToday"
      FROM paper_positions
      WHERE paper_account_id = ${input.accountId}::uuid
    `;
    const row = rows[0];
    const openCount = Number(row.openCount);
    const buysToday = Number(row.buysToday);
    const exposure = Number(row.exposure?.toString() ?? 0);
    const realizedToday = Number(row.realizedToday?.toString() ?? 0);
    if (openCount >= input.config.maxOpenPositions) return { passed: false, reason: "Max open paper positions reached." };
    if (input.config.maxDailyBuys > 0 && buysToday >= input.config.maxDailyBuys) return { passed: false, reason: "Max daily paper buys reached." };
    if (exposure + input.positionSizeUsd > input.config.maxTotalExposureUsd) return { passed: false, reason: "Max total paper exposure reached." };
    if (input.config.maxDailyLossUsd > 0 && realizedToday <= -Math.abs(input.config.maxDailyLossUsd)) {
      return { passed: false, reason: "Daily paper loss limit reached." };
    }
    return { passed: true };
  }
};
