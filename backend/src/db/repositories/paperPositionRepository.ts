import { prisma } from "../client.js";
import type { PaperPositionLike, PaperPositionStatus } from "../../services/sellSignalEngine.js";

type DecimalLike = { toString(): string } | number | null;

type PaperPositionRow = {
  id: string;
  sourceWallet: string;
  tokenAddress: string;
  pairAddress: string;
  chainId: string;
  dexId: string | null;
  entryTs: Date;
  entryPriceUsd: DecimalLike;
  quantity: DecimalLike;
  notionalUsd: DecimalLike;
  status: string;
  tp1Hit: boolean;
  peakPriceUsd: DecimalLike;
  peakLiquidityUsd: DecimalLike;
  exitTs: Date | null;
  exitPriceUsd: DecimalLike;
  realizedPnlUsd: DecimalLike;
  realizedReturnPct: DecimalLike;
  ruleVersion: string;
  createdAt: Date;
  updatedAt: Date;
};

function numberOrNull(value: DecimalLike) {
  if (value === null || value === undefined) return null;
  return Number(value.toString());
}

function numberValue(value: DecimalLike) {
  return numberOrNull(value) ?? 0;
}

export function mapPaperPosition(row: PaperPositionRow): PaperPositionLike & { createdAt: string; updatedAt: string } {
  return {
    id: row.id,
    sourceWallet: row.sourceWallet,
    tokenAddress: row.tokenAddress,
    pairAddress: row.pairAddress,
    chainId: row.chainId,
    dexId: row.dexId,
    entryTs: row.entryTs.toISOString(),
    entryPriceUsd: numberValue(row.entryPriceUsd),
    quantity: numberValue(row.quantity),
    notionalUsd: numberValue(row.notionalUsd),
    status: row.status as PaperPositionStatus,
    tp1Hit: row.tp1Hit,
    peakPriceUsd: numberOrNull(row.peakPriceUsd),
    peakLiquidityUsd: numberOrNull(row.peakLiquidityUsd),
    exitTs: row.exitTs?.toISOString() ?? null,
    exitPriceUsd: numberOrNull(row.exitPriceUsd),
    realizedPnlUsd: numberOrNull(row.realizedPnlUsd),
    realizedReturnPct: numberOrNull(row.realizedReturnPct),
    ruleVersion: row.ruleVersion,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}

const selectPaperPosition = `
  id,
  source_wallet AS "sourceWallet",
  token_address AS "tokenAddress",
  pair_address AS "pairAddress",
  chain_id AS "chainId",
  dex_id AS "dexId",
  entry_ts AS "entryTs",
  entry_price_usd AS "entryPriceUsd",
  quantity,
  notional_usd AS "notionalUsd",
  status,
  tp1_hit AS "tp1Hit",
  peak_price_usd AS "peakPriceUsd",
  peak_liquidity_usd AS "peakLiquidityUsd",
  exit_ts AS "exitTs",
  exit_price_usd AS "exitPriceUsd",
  realized_pnl_usd AS "realizedPnlUsd",
  realized_return_pct AS "realizedReturnPct",
  rule_version AS "ruleVersion",
  created_at AS "createdAt",
  updated_at AS "updatedAt"
`;

export const paperPositionRepository = {
  async listOpen(limit = 50) {
    const rows = await prisma.$queryRawUnsafe<PaperPositionRow[]>(
      `SELECT ${selectPaperPosition}
       FROM paper_positions
       WHERE status IN ('OPEN', 'PARTIAL')
       ORDER BY entry_ts DESC
       LIMIT $1`,
      limit
    );
    return rows.map(mapPaperPosition);
  },

  async findById(id: string) {
    const rows = await prisma.$queryRawUnsafe<PaperPositionRow[]>(
      `SELECT ${selectPaperPosition}
       FROM paper_positions
       WHERE id = $1::uuid
       LIMIT 1`,
      id
    );
    return rows[0] ? mapPaperPosition(rows[0]) : null;
  },

  async findOpenByTokenOrPair(input: { tokenAddress?: string; pairAddress?: string }) {
    const rows = await prisma.$queryRawUnsafe<PaperPositionRow[]>(
      `SELECT ${selectPaperPosition}
       FROM paper_positions
       WHERE status IN ('OPEN', 'PARTIAL')
         AND (
          ($1::text IS NOT NULL AND lower(token_address) = lower($1::text))
          OR ($2::text IS NOT NULL AND lower(pair_address) = lower($2::text))
         )
       ORDER BY entry_ts DESC
       LIMIT 1`,
      input.tokenAddress ?? null,
      input.pairAddress ?? null
    );
    return rows[0] ? mapPaperPosition(rows[0]) : null;
  },

  async updatePeaks(id: string, peakPriceUsd: number, peakLiquidityUsd: number | null) {
    await prisma.$executeRaw`
      UPDATE paper_positions
      SET peak_price_usd = ${peakPriceUsd},
          peak_liquidity_usd = ${peakLiquidityUsd},
          updated_at = now()
      WHERE id = ${id}::uuid
    `;
  },

  async markTp1(id: string) {
    await prisma.$executeRaw`
      UPDATE paper_positions
      SET tp1_hit = true,
          status = CASE WHEN status = 'OPEN' THEN 'PARTIAL' ELSE status END,
          updated_at = now()
      WHERE id = ${id}::uuid
    `;
  },

  async closePosition(input: {
    id: string;
    exitPriceUsd: number;
    realizedPnlUsd: number;
    realizedReturnPct: number;
    status?: "CLOSED" | "STOPPED";
  }) {
    await prisma.$executeRaw`
      UPDATE paper_positions
      SET status = ${input.status ?? "CLOSED"},
          exit_ts = now(),
          exit_price_usd = ${input.exitPriceUsd},
          realized_pnl_usd = ${input.realizedPnlUsd},
          realized_return_pct = ${input.realizedReturnPct},
          updated_at = now()
      WHERE id = ${input.id}::uuid
    `;
  },

  async create(input: {
    sourceWallet: string;
    tokenAddress: string;
    pairAddress: string;
    chainId?: string;
    dexId?: string | null;
    entryTs?: Date;
    entryPriceUsd: number;
    quantity: number;
    notionalUsd: number;
  }) {
    const rows = await prisma.$queryRaw<PaperPositionRow[]>`
      INSERT INTO paper_positions (
        source_wallet, token_address, pair_address, chain_id, dex_id, entry_ts,
        entry_price_usd, quantity, notional_usd, peak_price_usd
      )
      VALUES (
        ${input.sourceWallet}, ${input.tokenAddress}, ${input.pairAddress}, ${input.chainId ?? "solana"},
        ${input.dexId ?? null}, ${input.entryTs ?? new Date()}, ${input.entryPriceUsd}, ${input.quantity},
        ${input.notionalUsd}, ${input.entryPriceUsd}
      )
      RETURNING
        id, source_wallet AS "sourceWallet", token_address AS "tokenAddress", pair_address AS "pairAddress",
        chain_id AS "chainId", dex_id AS "dexId", entry_ts AS "entryTs", entry_price_usd AS "entryPriceUsd",
        quantity, notional_usd AS "notionalUsd", status, tp1_hit AS "tp1Hit",
        peak_price_usd AS "peakPriceUsd", peak_liquidity_usd AS "peakLiquidityUsd", exit_ts AS "exitTs",
        exit_price_usd AS "exitPriceUsd", realized_pnl_usd AS "realizedPnlUsd",
        realized_return_pct AS "realizedReturnPct", rule_version AS "ruleVersion",
        created_at AS "createdAt", updated_at AS "updatedAt"
    `;
    return mapPaperPosition(rows[0]);
  },

  async createPaperTradingPosition(input: {
    paperAccountId: string;
    buySignalId?: string | null;
    chainId: string;
    dexId?: string | null;
    tokenAddress: string;
    pairAddress: string;
    tokenName?: string | null;
    tokenSymbol?: string | null;
    dexScreenerUrl?: string | null;
    entryPriceUsd: number;
    tokenAmount: number;
    positionSizeUsd: number;
    marketCap?: number | null;
    liquidityUsd?: number | null;
    volume1h?: number | null;
  }) {
    const rows = await prisma.$queryRaw<Array<{ id: string }>>`
      INSERT INTO paper_positions (
        paper_account_id, buy_signal_id, source_wallet, token_address, pair_address, token_name, token_symbol,
        dex_screener_url, chain_id, dex_id, entry_ts, opened_at, entry_price_usd, average_entry_price_usd,
        current_price_usd, quantity, notional_usd, initial_position_size_usd, remaining_position_size_usd,
        initial_token_amount, remaining_token_amount, peak_price_usd, max_price_usd, min_price_usd,
        entry_market_cap, entry_liquidity_usd, entry_volume_1h, current_market_cap, current_liquidity_usd,
        current_volume_1h, status
      )
      VALUES (
        ${input.paperAccountId}::uuid, ${input.buySignalId ?? null}::uuid, 'PAPER_BOT',
        ${input.tokenAddress}, ${input.pairAddress}, ${input.tokenName ?? null}, ${input.tokenSymbol ?? null},
        ${input.dexScreenerUrl ?? null}, ${input.chainId}, ${input.dexId ?? null}, now(), now(),
        ${input.entryPriceUsd}, ${input.entryPriceUsd}, ${input.entryPriceUsd}, ${input.tokenAmount},
        ${input.positionSizeUsd}, ${input.positionSizeUsd}, ${input.positionSizeUsd}, ${input.tokenAmount},
        ${input.tokenAmount}, ${input.entryPriceUsd}, ${input.entryPriceUsd}, ${input.entryPriceUsd},
        ${input.marketCap ?? null}, ${input.liquidityUsd ?? null}, ${input.volume1h ?? null},
        ${input.marketCap ?? null}, ${input.liquidityUsd ?? null}, ${input.volume1h ?? null}, 'OPEN'
      )
      RETURNING id
    `;
    return this.findPaperTradingById(rows[0].id);
  },

  async findPaperTradingById(id: string) {
    const rows = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT
        id, paper_account_id AS "paperAccountId", buy_signal_id AS "buySignalId", token_address AS "tokenAddress",
        pair_address AS "pairAddress", token_name AS "tokenName", token_symbol AS "tokenSymbol",
        dex_screener_url AS "dexScreenerUrl", chain_id AS "chainId", dex_id AS "dexId", status,
        entry_price_usd AS "entryPriceUsd", average_entry_price_usd AS "averageEntryPriceUsd",
        current_price_usd AS "currentPriceUsd", initial_position_size_usd AS "initialPositionSizeUsd",
        remaining_position_size_usd AS "remainingPositionSizeUsd", initial_token_amount AS "initialTokenAmount",
        remaining_token_amount AS "remainingTokenAmount", realized_pnl_usd AS "realizedPnlUsd",
        unrealized_pnl_usd AS "unrealizedPnlUsd", realized_return_pct AS "realizedPnlPercent",
        unrealized_pnl_percent AS "unrealizedPnlPercent", max_price_usd AS "maxPriceUsd",
        min_price_usd AS "minPriceUsd", max_gain_percent AS "maxGainPercent",
        max_drawdown_percent AS "maxDrawdownPercent", entry_market_cap AS "entryMarketCap",
        entry_liquidity_usd AS "entryLiquidityUsd", entry_volume_1h AS "entryVolume1h",
        current_market_cap AS "currentMarketCap", current_liquidity_usd AS "currentLiquidityUsd",
        current_volume_1h AS "currentVolume1h", opened_at AS "openedAt", last_checked_at AS "lastCheckedAt",
        closed_at AS "closedAt", exit_reason AS "exitReason", created_at AS "createdAt", updated_at AS "updatedAt"
       FROM paper_positions
       WHERE id = $1::uuid
       LIMIT 1`,
      id
    );
    return rows[0] ? mapPaperTradingPosition(rows[0]) : null;
  },

  async listPaperTrading(input: { status?: "open" | "closed" | "all"; limit?: number } = {}) {
    const status = input.status ?? "all";
    const rows = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT
        id, paper_account_id AS "paperAccountId", buy_signal_id AS "buySignalId", token_address AS "tokenAddress",
        pair_address AS "pairAddress", token_name AS "tokenName", token_symbol AS "tokenSymbol",
        dex_screener_url AS "dexScreenerUrl", chain_id AS "chainId", dex_id AS "dexId", status,
        entry_price_usd AS "entryPriceUsd", average_entry_price_usd AS "averageEntryPriceUsd",
        current_price_usd AS "currentPriceUsd", initial_position_size_usd AS "initialPositionSizeUsd",
        remaining_position_size_usd AS "remainingPositionSizeUsd", initial_token_amount AS "initialTokenAmount",
        remaining_token_amount AS "remainingTokenAmount", realized_pnl_usd AS "realizedPnlUsd",
        unrealized_pnl_usd AS "unrealizedPnlUsd", realized_return_pct AS "realizedPnlPercent",
        unrealized_pnl_percent AS "unrealizedPnlPercent", max_price_usd AS "maxPriceUsd",
        min_price_usd AS "minPriceUsd", max_gain_percent AS "maxGainPercent",
        max_drawdown_percent AS "maxDrawdownPercent", entry_market_cap AS "entryMarketCap",
        entry_liquidity_usd AS "entryLiquidityUsd", entry_volume_1h AS "entryVolume1h",
        current_market_cap AS "currentMarketCap", current_liquidity_usd AS "currentLiquidityUsd",
        current_volume_1h AS "currentVolume1h", opened_at AS "openedAt", last_checked_at AS "lastCheckedAt",
        closed_at AS "closedAt", exit_reason AS "exitReason", created_at AS "createdAt", updated_at AS "updatedAt"
       FROM paper_positions
       WHERE paper_account_id IS NOT NULL
         AND (
          $1::text = 'all'
          OR ($1::text = 'open' AND status IN ('OPEN', 'PARTIALLY_CLOSED'))
          OR ($1::text = 'closed' AND status NOT IN ('OPEN', 'PARTIALLY_CLOSED'))
         )
       ORDER BY COALESCE(opened_at, created_at) DESC
       LIMIT $2`,
      status,
      Math.min(input.limit ?? 100, 250)
    );
    return rows.map(mapPaperTradingPosition);
  },

  async findOpenPaperTradingByToken(tokenAddress: string) {
    const rows = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT id FROM paper_positions
       WHERE paper_account_id IS NOT NULL
         AND status IN ('OPEN', 'PARTIALLY_CLOSED')
         AND lower(token_address) = lower($1)
       LIMIT 1`,
      tokenAddress
    );
    return rows[0]?.id ? this.findPaperTradingById(String(rows[0].id)) : null;
  },

  async updatePaperTradingSnapshot(input: {
    id: string;
    currentPriceUsd: number;
    currentMarketCap?: number | null;
    currentLiquidityUsd?: number | null;
    currentVolume1h?: number | null;
    unrealizedPnlUsd: number;
    unrealizedPnlPercent: number;
    maxPriceUsd: number;
    minPriceUsd: number;
    maxGainPercent: number;
    maxDrawdownPercent: number;
  }) {
    await prisma.$executeRaw`
      UPDATE paper_positions
      SET current_price_usd = ${input.currentPriceUsd},
          current_market_cap = ${input.currentMarketCap ?? null},
          current_liquidity_usd = ${input.currentLiquidityUsd ?? null},
          current_volume_1h = ${input.currentVolume1h ?? null},
          unrealized_pnl_usd = ${input.unrealizedPnlUsd},
          unrealized_pnl_percent = ${input.unrealizedPnlPercent},
          max_price_usd = ${input.maxPriceUsd},
          min_price_usd = ${input.minPriceUsd},
          max_gain_percent = ${input.maxGainPercent},
          max_drawdown_percent = ${input.maxDrawdownPercent},
          last_checked_at = now(),
          updated_at = now()
      WHERE id = ${input.id}::uuid
    `;
    return this.findPaperTradingById(input.id);
  },

  async applyPaperSell(input: {
    id: string;
    remainingTokenAmount: number;
    remainingPositionSizeUsd: number;
    realizedPnlUsd: number;
    realizedPnlPercent: number;
    currentPriceUsd: number;
    status: string;
    exitReason: string;
  }) {
    await prisma.$executeRaw`
      UPDATE paper_positions
      SET remaining_token_amount = ${input.remainingTokenAmount},
          remaining_position_size_usd = ${input.remainingPositionSizeUsd},
          realized_pnl_usd = COALESCE(realized_pnl_usd, 0) + ${input.realizedPnlUsd},
          realized_return_pct = ${input.realizedPnlPercent},
          current_price_usd = ${input.currentPriceUsd},
          status = ${input.status},
          closed_at = CASE WHEN ${input.status} IN ('CLOSED', 'STOPPED_OUT', 'TAKE_PROFIT_CLOSED', 'EMERGENCY_CLOSED', 'EXPIRED') THEN now() ELSE closed_at END,
          exit_ts = CASE WHEN ${input.status} IN ('CLOSED', 'STOPPED_OUT', 'TAKE_PROFIT_CLOSED', 'EMERGENCY_CLOSED', 'EXPIRED') THEN now() ELSE exit_ts END,
          exit_price_usd = CASE WHEN ${input.status} IN ('CLOSED', 'STOPPED_OUT', 'TAKE_PROFIT_CLOSED', 'EMERGENCY_CLOSED', 'EXPIRED') THEN ${input.currentPriceUsd} ELSE exit_price_usd END,
          exit_reason = ${input.exitReason},
          updated_at = now()
      WHERE id = ${input.id}::uuid
    `;
    return this.findPaperTradingById(input.id);
  }
};

function decimalField(row: Record<string, unknown>, key: string) {
  const value = row[key] as DecimalLike;
  if (value === null || value === undefined) return null;
  return Number(value.toString());
}

function stringField(row: Record<string, unknown>, key: string) {
  const value = row[key];
  return value === null || value === undefined ? null : String(value);
}

function dateField(row: Record<string, unknown>, key: string) {
  const value = row[key] as Date | null | undefined;
  return value instanceof Date ? value.toISOString() : null;
}

export function mapPaperTradingPosition(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    paperAccountId: stringField(row, "paperAccountId"),
    buySignalId: stringField(row, "buySignalId"),
    tokenAddress: String(row.tokenAddress),
    pairAddress: String(row.pairAddress),
    tokenName: stringField(row, "tokenName"),
    tokenSymbol: stringField(row, "tokenSymbol"),
    dexScreenerUrl: stringField(row, "dexScreenerUrl"),
    chainId: String(row.chainId ?? "solana"),
    dexId: stringField(row, "dexId"),
    status: String(row.status),
    entryPriceUsd: decimalField(row, "entryPriceUsd") ?? 0,
    averageEntryPriceUsd: decimalField(row, "averageEntryPriceUsd") ?? decimalField(row, "entryPriceUsd") ?? 0,
    currentPriceUsd: decimalField(row, "currentPriceUsd"),
    initialPositionSizeUsd: decimalField(row, "initialPositionSizeUsd") ?? 0,
    remainingPositionSizeUsd: decimalField(row, "remainingPositionSizeUsd") ?? 0,
    initialTokenAmount: decimalField(row, "initialTokenAmount") ?? 0,
    remainingTokenAmount: decimalField(row, "remainingTokenAmount") ?? 0,
    realizedPnlUsd: decimalField(row, "realizedPnlUsd") ?? 0,
    unrealizedPnlUsd: decimalField(row, "unrealizedPnlUsd") ?? 0,
    realizedPnlPercent: decimalField(row, "realizedPnlPercent") ?? 0,
    unrealizedPnlPercent: decimalField(row, "unrealizedPnlPercent") ?? 0,
    maxPriceUsd: decimalField(row, "maxPriceUsd"),
    minPriceUsd: decimalField(row, "minPriceUsd"),
    maxGainPercent: decimalField(row, "maxGainPercent") ?? 0,
    maxDrawdownPercent: decimalField(row, "maxDrawdownPercent") ?? 0,
    entryMarketCap: decimalField(row, "entryMarketCap"),
    entryLiquidityUsd: decimalField(row, "entryLiquidityUsd"),
    entryVolume1h: decimalField(row, "entryVolume1h"),
    currentMarketCap: decimalField(row, "currentMarketCap"),
    currentLiquidityUsd: decimalField(row, "currentLiquidityUsd"),
    currentVolume1h: decimalField(row, "currentVolume1h"),
    openedAt: dateField(row, "openedAt"),
    lastCheckedAt: dateField(row, "lastCheckedAt"),
    closedAt: dateField(row, "closedAt"),
    exitReason: stringField(row, "exitReason"),
    createdAt: dateField(row, "createdAt"),
    updatedAt: dateField(row, "updatedAt")
  };
}
