import { Prisma } from "@prisma/client";
import { prisma } from "../client.js";

export const paperCapitalAdjustmentRepository = {
  async summary(accountId: string) {
    const rows = await prisma.$queryRaw<Array<{
      cumulativeDepositsUsd: { toString(): string };
      depositCount: bigint;
      latestDepositAt: Date | null;
    }>>`
      SELECT COALESCE(sum(amount_usd), 0) AS "cumulativeDepositsUsd",
        count(*)::bigint AS "depositCount", max(created_at) AS "latestDepositAt"
      FROM paper_capital_adjustments
      WHERE paper_account_id = ${accountId}::uuid
        AND adjustment_type = 'PAPER_CAPITAL_ADJUSTMENT'
    `;
    const row = rows[0];
    return {
      cumulativeDepositsUsd: Number(row?.cumulativeDepositsUsd?.toString() ?? 0),
      depositCount: Number(row?.depositCount ?? 0),
      latestDepositAt: row?.latestDepositAt?.toISOString() ?? null
    };
  },

  async depositToTarget(input: { accountId: string; targetCashUsd: number; reason: string }) {
    return prisma.$transaction(async (tx) => {
      const accounts = await tx.$queryRaw<Array<{ cashBalanceUsd: { toString(): string } }>>`
        SELECT cash_balance_usd AS "cashBalanceUsd"
        FROM paper_accounts WHERE id = ${input.accountId}::uuid
        FOR UPDATE
      `;
      const beforeCashUsd = Number(accounts[0]?.cashBalanceUsd?.toString() ?? 0);
      const amountUsd = Number(Math.max(0, input.targetCashUsd - beforeCashUsd).toFixed(2));
      if (amountUsd <= 0) return { applied: false, beforeCashUsd, amountUsd: 0, afterCashUsd: beforeCashUsd };

      const rows = await tx.$queryRaw<Array<{ id: string; createdAt: Date }>>`
        INSERT INTO paper_capital_adjustments (
          paper_account_id, adjustment_type, amount_usd, reason, metadata_json
        ) VALUES (
          ${input.accountId}::uuid, 'PAPER_CAPITAL_ADJUSTMENT', ${amountUsd}, ${input.reason},
          ${{ targetCashUsd: input.targetCashUsd, beforeCashUsd } as Prisma.InputJsonValue}
        )
        RETURNING id, created_at AS "createdAt"
      `;
      await tx.$executeRaw`
        UPDATE paper_accounts
        SET cash_balance_usd = cash_balance_usd + ${amountUsd},
          total_equity_usd = total_equity_usd + ${amountUsd}, updated_at = now()
        WHERE id = ${input.accountId}::uuid
      `;
      return {
        applied: true,
        adjustmentId: rows[0]?.id ?? null,
        createdAt: rows[0]?.createdAt?.toISOString() ?? null,
        beforeCashUsd,
        amountUsd,
        afterCashUsd: Number((beforeCashUsd + amountUsd).toFixed(2))
      };
    });
  }
};

