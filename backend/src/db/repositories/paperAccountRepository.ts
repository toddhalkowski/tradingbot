import { prisma } from "../client.js";

type DecimalLike = { toString(): string } | number | null;

export type PaperAccountRecord = {
  id: string;
  name: string;
  startingBalanceUsd: DecimalLike;
  cashBalanceUsd: DecimalLike;
  openPositionValueUsd: DecimalLike;
  realizedPnlUsd: DecimalLike;
  unrealizedPnlUsd: DecimalLike;
  totalEquityUsd: DecimalLike;
  maxOpenPositions: number;
  maxPositionSizeUsd: DecimalLike;
  maxDailyBuys: number;
  maxDailyLossUsd: DecimalLike;
  maxTotalExposureUsd: DecimalLike;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
};

function num(value: DecimalLike) {
  if (value === null || value === undefined) return 0;
  return Number(value.toString());
}

export function mapPaperAccount(row: PaperAccountRecord) {
  const raw = row as PaperAccountRecord & { created_at?: Date; updated_at?: Date };
  const createdAt = row.createdAt ?? raw.created_at;
  const updatedAt = row.updatedAt ?? raw.updated_at;
  return {
    id: row.id,
    name: row.name,
    startingBalanceUsd: num(row.startingBalanceUsd),
    cashBalanceUsd: num(row.cashBalanceUsd),
    openPositionValueUsd: num(row.openPositionValueUsd),
    realizedPnlUsd: num(row.realizedPnlUsd),
    unrealizedPnlUsd: num(row.unrealizedPnlUsd),
    totalEquityUsd: num(row.totalEquityUsd),
    maxOpenPositions: row.maxOpenPositions,
    maxPositionSizeUsd: num(row.maxPositionSizeUsd),
    maxDailyBuys: row.maxDailyBuys,
    maxDailyLossUsd: num(row.maxDailyLossUsd),
    maxTotalExposureUsd: num(row.maxTotalExposureUsd),
    isActive: row.isActive,
    createdAt: createdAt instanceof Date ? createdAt.toISOString() : new Date().toISOString(),
    updatedAt: updatedAt instanceof Date ? updatedAt.toISOString() : new Date().toISOString()
  };
}

const selectAccount = `
  id, name, starting_balance_usd AS "startingBalanceUsd", cash_balance_usd AS "cashBalanceUsd",
  open_position_value_usd AS "openPositionValueUsd", realized_pnl_usd AS "realizedPnlUsd",
  unrealized_pnl_usd AS "unrealizedPnlUsd", total_equity_usd AS "totalEquityUsd",
  max_open_positions AS "maxOpenPositions", max_position_size_usd AS "maxPositionSizeUsd",
  max_daily_buys AS "maxDailyBuys", max_daily_loss_usd AS "maxDailyLossUsd",
  max_total_exposure_usd AS "maxTotalExposureUsd", is_active AS "isActive",
  created_at AS "createdAt", updated_at AS "updatedAt"
`;

export const paperAccountRepository = {
  async getActive() {
    const rows = await prisma.$queryRawUnsafe<PaperAccountRecord[]>(
      `SELECT ${selectAccount} FROM paper_accounts
       WHERE is_active = true
       ORDER BY CASE WHEN name = 'Default Paper Account' THEN 0 ELSE 1 END, created_at
       LIMIT 1`
    );
    return rows[0] ? mapPaperAccount(rows[0]) : null;
  },

  async getByName(name: string) {
    const rows = await prisma.$queryRawUnsafe<PaperAccountRecord[]>(
      `SELECT ${selectAccount} FROM paper_accounts WHERE name = $1 LIMIT 1`,
      name
    );
    return rows[0] ? mapPaperAccount(rows[0]) : null;
  },

  async getById(id: string) {
    const rows = await prisma.$queryRawUnsafe<PaperAccountRecord[]>(
      `SELECT ${selectAccount} FROM paper_accounts WHERE id = $1::uuid LIMIT 1`,
      id
    );
    return rows[0] ? mapPaperAccount(rows[0]) : null;
  },

  async getOrCreateNamed(name: string, config: {
    startingBalanceUsd: number;
    maxOpenPositions: number;
    maxPositionUsd: number;
    maxDailyBuys: number;
    maxDailyLossUsd: number;
    maxTotalExposureUsd: number;
  }) {
    const existing = await this.getByName(name);
    if (existing) {
      await prisma.$executeRaw`
        UPDATE paper_accounts SET
          max_open_positions=${config.maxOpenPositions},
          max_position_size_usd=${config.maxPositionUsd},
          max_daily_buys=${config.maxDailyBuys},
          max_daily_loss_usd=${config.maxDailyLossUsd},
          max_total_exposure_usd=${config.maxTotalExposureUsd},updated_at=now()
        WHERE id=${existing.id}::uuid
      `;
      return (await this.getByName(name)) ?? existing;
    }
    // Do not interpolate `selectAccount` into a tagged query's RETURNING
    // clause: Prisma parameterizes it as a string value rather than SQL and
    // produces a row with none of the expected account fields. Insert first,
    // then read through the canonical aliased selector.
    await prisma.$executeRaw`
      INSERT INTO paper_accounts (
        name, starting_balance_usd, cash_balance_usd, total_equity_usd, max_open_positions,
        max_position_size_usd, max_daily_buys, max_daily_loss_usd, max_total_exposure_usd, is_active
      ) VALUES (
        ${name}, ${config.startingBalanceUsd}, ${config.startingBalanceUsd}, ${config.startingBalanceUsd},
        ${config.maxOpenPositions}, ${config.maxPositionUsd}, ${config.maxDailyBuys},
        ${config.maxDailyLossUsd}, ${config.maxTotalExposureUsd}, false
      ) ON CONFLICT(name) DO NOTHING
    `;
    const created = await this.getByName(name);
    if (!created) throw new Error(`Unable to create paper account: ${name}`);
    return created;
  },

  async getOrCreateActive(config: {
    startingBalanceUsd: number;
    maxOpenPositions: number;
    maxPositionUsd: number;
    maxDailyBuys: number;
    maxDailyLossUsd: number;
    maxTotalExposureUsd: number;
  }) {
    const existing = await this.getActive();
    if (existing) {
      await prisma.$executeRaw`
        UPDATE paper_accounts
        SET max_open_positions = ${config.maxOpenPositions},
            max_position_size_usd = ${config.maxPositionUsd},
            max_daily_buys = ${config.maxDailyBuys},
            max_daily_loss_usd = ${config.maxDailyLossUsd},
            max_total_exposure_usd = ${config.maxTotalExposureUsd},
            updated_at = now()
        WHERE id = ${existing.id}::uuid
      `;
      return this.getActive();
    }
    const rows = await prisma.$queryRaw<PaperAccountRecord[]>`
      INSERT INTO paper_accounts (
        name, starting_balance_usd, cash_balance_usd, total_equity_usd, max_open_positions,
        max_position_size_usd, max_daily_buys, max_daily_loss_usd, max_total_exposure_usd
      )
      VALUES (
        'Default Paper Account', ${config.startingBalanceUsd}, ${config.startingBalanceUsd}, ${config.startingBalanceUsd},
        ${config.maxOpenPositions}, ${config.maxPositionUsd}, ${config.maxDailyBuys}, ${config.maxDailyLossUsd},
        ${config.maxTotalExposureUsd}
      )
      RETURNING ${selectAccount}
    `;
    return mapPaperAccount(rows[0]);
  },

  async recalculate(accountId: string) {
    await prisma.$executeRaw`
      WITH position_totals AS (
        SELECT
          COALESCE(
            sum(remaining_token_amount * current_price_usd)
              FILTER (WHERE status IN ('OPEN', 'PARTIALLY_CLOSED') AND remaining_token_amount > 0),
            0
          ) AS open_value,
          COALESCE(
            sum(unrealized_pnl_usd)
              FILTER (WHERE status IN ('OPEN', 'PARTIALLY_CLOSED') AND remaining_token_amount > 0),
            0
          ) AS unrealized_pnl,
          COALESCE(sum(realized_pnl_usd), 0) AS position_realized_pnl
        FROM paper_positions
        WHERE paper_account_id = ${accountId}::uuid
      ), adjustment_totals AS (
        SELECT COALESCE(sum(amount_usd), 0) AS deposits
        FROM paper_capital_adjustments
        WHERE paper_account_id = ${accountId}::uuid
          AND adjustment_type = 'PAPER_CAPITAL_ADJUSTMENT'
      )
      UPDATE paper_accounts account
      SET open_position_value_usd = position_totals.open_value,
          unrealized_pnl_usd = position_totals.unrealized_pnl,
          realized_pnl_usd = position_totals.position_realized_pnl,
          cash_balance_usd = account.starting_balance_usd
            + adjustment_totals.deposits
            + position_totals.position_realized_pnl
            + position_totals.unrealized_pnl
            - position_totals.open_value,
          total_equity_usd = account.starting_balance_usd
            + adjustment_totals.deposits
            + position_totals.position_realized_pnl
            + position_totals.unrealized_pnl,
          updated_at = now()
      FROM position_totals, adjustment_totals
      WHERE account.id = ${accountId}::uuid
    `;
    return this.getById(accountId);
  },

  async reset(accountId: string, startingBalanceUsd: number) {
    await prisma.$transaction([
      prisma.$executeRaw`DELETE FROM paper_trade_events WHERE paper_position_id IN (SELECT id FROM paper_positions WHERE paper_account_id = ${accountId}::uuid)`,
      prisma.$executeRaw`DELETE FROM paper_fills WHERE paper_position_id IN (SELECT id FROM paper_positions WHERE paper_account_id = ${accountId}::uuid)`,
      prisma.$executeRaw`DELETE FROM paper_orders WHERE paper_account_id = ${accountId}::uuid`,
      prisma.$executeRaw`DELETE FROM paper_positions WHERE paper_account_id = ${accountId}::uuid`,
      prisma.$executeRaw`DELETE FROM paper_trade_metrics WHERE paper_account_id = ${accountId}::uuid`,
      prisma.$executeRaw`
        UPDATE paper_accounts
        SET starting_balance_usd = ${startingBalanceUsd}, cash_balance_usd = ${startingBalanceUsd},
            open_position_value_usd = 0, realized_pnl_usd = 0, unrealized_pnl_usd = 0,
            total_equity_usd = ${startingBalanceUsd}, updated_at = now()
        WHERE id = ${accountId}::uuid
      `
    ]);
    return this.getById(accountId);
  }
};
