import { prisma } from "../client.js";

export const paperTradeMetricsRepository = {
  async upsertToday(accountId: string) {
    await prisma.$executeRaw`
      INSERT INTO paper_trade_metrics (
        paper_account_id, date, total_trades, wins, losses, win_rate, realized_pnl_usd,
        unrealized_pnl_usd, average_return_percent, best_trade_percent, worst_trade_percent,
        max_drawdown_percent, hit_2x_count, hit_3x_count, hit_5x_count, stopped_out_count,
        emergency_exit_count
      )
      SELECT
        ${accountId}::uuid,
        CURRENT_DATE,
        count(*) FILTER (WHERE status NOT IN ('OPEN', 'PARTIALLY_CLOSED')),
        count(*) FILTER (WHERE status NOT IN ('OPEN', 'PARTIALLY_CLOSED') AND COALESCE(realized_pnl_usd, 0) > 0),
        count(*) FILTER (WHERE status NOT IN ('OPEN', 'PARTIALLY_CLOSED') AND COALESCE(realized_pnl_usd, 0) <= 0),
        CASE
          WHEN count(*) FILTER (WHERE status NOT IN ('OPEN', 'PARTIALLY_CLOSED')) = 0 THEN 0
          ELSE (count(*) FILTER (WHERE status NOT IN ('OPEN', 'PARTIALLY_CLOSED') AND COALESCE(realized_pnl_usd, 0) > 0)::numeric /
                count(*) FILTER (WHERE status NOT IN ('OPEN', 'PARTIALLY_CLOSED'))::numeric) * 100
        END,
        COALESCE(sum(realized_pnl_usd), 0),
        COALESCE(sum(unrealized_pnl_usd), 0),
        COALESCE(avg(realized_return_pct) FILTER (WHERE status NOT IN ('OPEN', 'PARTIALLY_CLOSED')), 0),
        COALESCE(max(realized_return_pct) FILTER (WHERE status NOT IN ('OPEN', 'PARTIALLY_CLOSED')), 0),
        COALESCE(min(realized_return_pct) FILTER (WHERE status NOT IN ('OPEN', 'PARTIALLY_CLOSED')), 0),
        COALESCE(max(max_drawdown_percent), 0),
        count(*) FILTER (WHERE max_gain_percent >= 100),
        count(*) FILTER (WHERE max_gain_percent >= 200),
        count(*) FILTER (WHERE max_gain_percent >= 400),
        count(*) FILTER (WHERE status = 'STOPPED_OUT'),
        count(*) FILTER (WHERE status = 'EMERGENCY_CLOSED')
      FROM paper_positions
      WHERE paper_account_id = ${accountId}::uuid
      ON CONFLICT (paper_account_id, date)
      DO UPDATE SET
        total_trades = EXCLUDED.total_trades,
        wins = EXCLUDED.wins,
        losses = EXCLUDED.losses,
        win_rate = EXCLUDED.win_rate,
        realized_pnl_usd = EXCLUDED.realized_pnl_usd,
        unrealized_pnl_usd = EXCLUDED.unrealized_pnl_usd,
        average_return_percent = EXCLUDED.average_return_percent,
        best_trade_percent = EXCLUDED.best_trade_percent,
        worst_trade_percent = EXCLUDED.worst_trade_percent,
        max_drawdown_percent = EXCLUDED.max_drawdown_percent,
        hit_2x_count = EXCLUDED.hit_2x_count,
        hit_3x_count = EXCLUDED.hit_3x_count,
        hit_5x_count = EXCLUDED.hit_5x_count,
        stopped_out_count = EXCLUDED.stopped_out_count,
        emergency_exit_count = EXCLUDED.emergency_exit_count,
        updated_at = now()
    `;
  }
};
