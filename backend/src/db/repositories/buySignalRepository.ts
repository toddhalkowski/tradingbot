import { prisma } from "../client.js";
import { Prisma } from "@prisma/client";
import type { BuySignalEvaluation } from "../../services/buyStrategy/types.js";
import type { BuySellPlan } from "../../services/buyStrategy/types.js";

type DecimalLike = { toString(): string } | number | null;

export type BuySignalRecord = {
  id: string;
  chainId: string;
  tokenAddress: string;
  pairAddress: string;
  tokenName: string | null;
  tokenSymbol: string | null;
  dexId: string | null;
  dexScreenerUrl: string | null;
  signalType: string;
  recommendation: string;
  buyScore: number;
  riskLevel: string;
  setupType: string;
  suggestedPositionUsd: DecimalLike;
  status: string;
  rejectionReason: string | null;
  decisionContextJson: Record<string, unknown> | null;
  priceUsd: DecimalLike;
  marketCap: DecimalLike;
  fdv: DecimalLike;
  liquidityUsd: DecimalLike;
  volume5m: DecimalLike;
  volume1h: DecimalLike;
  volume6h: DecimalLike;
  volume24h: DecimalLike;
  buys5m: number | null;
  sells5m: number | null;
  buys1h: number | null;
  sells1h: number | null;
  priceChange5m: DecimalLike;
  priceChange1h: DecimalLike;
  priceChange6h: DecimalLike;
  priceChange24h: DecimalLike;
  pairCreatedAt: Date | null;
  pairAgeMinutes: number | null;
  smartWalletBuys15m: number;
  smartWalletBuys30m: number;
  smartWalletBuys2h: number;
  smartWalletSells30m: number;
  smartWalletSells2h: number;
  smartWalletNetFlowUsd: DecimalLike;
  averageSmartWalletScore: DecimalLike;
  highestSmartWalletScore: number | null;
  smartWalletConfirmationLevel: string;
  marketCapScore: number;
  liquidityScore: number;
  volumeScore: number;
  transactionScore: number;
  momentumScore: number;
  pairAgeScore: number;
  smartWalletScore: number;
  dataQualityScore: number;
  riskPenalty: number;
  plannedStopLossPercent: DecimalLike;
  plannedTakeProfit1Percent: DecimalLike;
  plannedTakeProfit1SizePercent: DecimalLike;
  plannedTakeProfit2Percent: DecimalLike;
  plannedTakeProfit2SizePercent: DecimalLike;
  plannedTakeProfit3Percent: DecimalLike;
  plannedTakeProfit3SizePercent: DecimalLike;
  plannedMoonbagPercent: DecimalLike;
  paperTradeStatus: string;
  paperPositionId: string | null;
  paperProcessedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

function toNumber(value: DecimalLike) {
  if (value === null || value === undefined) return null;
  return Number(value.toString());
}

export function mapBuySignal(row: BuySignalRecord) {
  return {
    id: row.id,
    chainId: row.chainId,
    tokenAddress: row.tokenAddress,
    pairAddress: row.pairAddress,
    tokenName: row.tokenName,
    tokenSymbol: row.tokenSymbol,
    dexId: row.dexId,
    dexScreenerUrl: row.dexScreenerUrl,
    signalType: row.signalType,
    recommendation: row.recommendation,
    buyScore: row.buyScore,
    riskLevel: row.riskLevel,
    setupType: row.setupType,
    suggestedPositionUsd: toNumber(row.suggestedPositionUsd),
    status: row.status,
    rejectionReason: row.rejectionReason,
    decisionContextJson: row.decisionContextJson,
    priceUsd: toNumber(row.priceUsd),
    marketCap: toNumber(row.marketCap),
    fdv: toNumber(row.fdv),
    liquidityUsd: toNumber(row.liquidityUsd),
    volume5m: toNumber(row.volume5m),
    volume1h: toNumber(row.volume1h),
    volume6h: toNumber(row.volume6h),
    volume24h: toNumber(row.volume24h),
    buys5m: row.buys5m,
    sells5m: row.sells5m,
    buys1h: row.buys1h,
    sells1h: row.sells1h,
    priceChange5m: toNumber(row.priceChange5m),
    priceChange1h: toNumber(row.priceChange1h),
    priceChange6h: toNumber(row.priceChange6h),
    priceChange24h: toNumber(row.priceChange24h),
    pairCreatedAt: row.pairCreatedAt?.toISOString() ?? null,
    pairAgeMinutes: row.pairAgeMinutes,
    smartWalletBuys15m: row.smartWalletBuys15m,
    smartWalletBuys30m: row.smartWalletBuys30m,
    smartWalletBuys2h: row.smartWalletBuys2h,
    smartWalletSells30m: row.smartWalletSells30m,
    smartWalletSells2h: row.smartWalletSells2h,
    smartWalletNetFlowUsd: toNumber(row.smartWalletNetFlowUsd),
    averageSmartWalletScore: toNumber(row.averageSmartWalletScore),
    highestSmartWalletScore: row.highestSmartWalletScore,
    smartWalletConfirmationLevel: row.smartWalletConfirmationLevel,
    marketCapScore: row.marketCapScore,
    liquidityScore: row.liquidityScore,
    volumeScore: row.volumeScore,
    transactionScore: row.transactionScore,
    momentumScore: row.momentumScore,
    pairAgeScore: row.pairAgeScore,
    smartWalletScore: row.smartWalletScore,
    dataQualityScore: row.dataQualityScore,
    riskPenalty: row.riskPenalty,
    sellPlan: {
      plannedStopLossPercent: toNumber(row.plannedStopLossPercent),
      plannedTakeProfit1Percent: toNumber(row.plannedTakeProfit1Percent),
      plannedTakeProfit1SizePercent: toNumber(row.plannedTakeProfit1SizePercent),
      plannedTakeProfit2Percent: toNumber(row.plannedTakeProfit2Percent),
      plannedTakeProfit2SizePercent: toNumber(row.plannedTakeProfit2SizePercent),
      plannedTakeProfit3Percent: toNumber(row.plannedTakeProfit3Percent),
      plannedTakeProfit3SizePercent: toNumber(row.plannedTakeProfit3SizePercent),
      plannedMoonbagPercent: toNumber(row.plannedMoonbagPercent)
    },
    paperTradeStatus: row.paperTradeStatus,
    paperPositionId: row.paperPositionId,
    paperProcessedAt: row.paperProcessedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}

const selectBuySignal = `
  id, chain_id AS "chainId", token_address AS "tokenAddress", pair_address AS "pairAddress",
  token_name AS "tokenName", token_symbol AS "tokenSymbol", dex_id AS "dexId",
  dex_screener_url AS "dexScreenerUrl", signal_type AS "signalType", recommendation,
  buy_score AS "buyScore", risk_level AS "riskLevel", setup_type AS "setupType",
  suggested_position_usd AS "suggestedPositionUsd", status, rejection_reason AS "rejectionReason",
  decision_context_json AS "decisionContextJson",
  price_usd AS "priceUsd", market_cap AS "marketCap", fdv, liquidity_usd AS "liquidityUsd",
  volume_5m AS "volume5m", volume_1h AS "volume1h", volume_6h AS "volume6h", volume_24h AS "volume24h",
  buys_5m AS "buys5m", sells_5m AS "sells5m", buys_1h AS "buys1h", sells_1h AS "sells1h",
  price_change_5m AS "priceChange5m", price_change_1h AS "priceChange1h",
  price_change_6h AS "priceChange6h", price_change_24h AS "priceChange24h",
  pair_created_at AS "pairCreatedAt", pair_age_minutes AS "pairAgeMinutes",
  smart_wallet_buys_15m AS "smartWalletBuys15m", smart_wallet_buys_30m AS "smartWalletBuys30m",
  smart_wallet_buys_2h AS "smartWalletBuys2h", smart_wallet_sells_30m AS "smartWalletSells30m",
  smart_wallet_sells_2h AS "smartWalletSells2h", smart_wallet_net_flow_usd AS "smartWalletNetFlowUsd",
  average_smart_wallet_score AS "averageSmartWalletScore", highest_smart_wallet_score AS "highestSmartWalletScore",
  smart_wallet_confirmation_level AS "smartWalletConfirmationLevel",
  market_cap_score AS "marketCapScore", liquidity_score AS "liquidityScore", volume_score AS "volumeScore",
  transaction_score AS "transactionScore", momentum_score AS "momentumScore", pair_age_score AS "pairAgeScore",
  smart_wallet_score AS "smartWalletScore", data_quality_score AS "dataQualityScore", risk_penalty AS "riskPenalty",
  planned_stop_loss_percent AS "plannedStopLossPercent",
  planned_take_profit_1_percent AS "plannedTakeProfit1Percent",
  planned_take_profit_1_size_percent AS "plannedTakeProfit1SizePercent",
  planned_take_profit_2_percent AS "plannedTakeProfit2Percent",
  planned_take_profit_2_size_percent AS "plannedTakeProfit2SizePercent",
  planned_take_profit_3_percent AS "plannedTakeProfit3Percent",
  planned_take_profit_3_size_percent AS "plannedTakeProfit3SizePercent",
  planned_moonbag_percent AS "plannedMoonbagPercent",
  paper_trade_status AS "paperTradeStatus", paper_position_id AS "paperPositionId",
  paper_processed_at AS "paperProcessedAt",
  created_at AS "createdAt", updated_at AS "updatedAt"
`;

export const buySignalRepository = {
  async recordRejectionSummary(input: {
    rejectionReason: string;
    setupType: string;
    recommendation: string;
    buyScore: number;
    tokenAddress: string;
    pairAddress: string;
    context?: Record<string, unknown>;
  }) {
    const contextJson = JSON.stringify(input.context ?? {});
    await prisma.$executeRaw`
      INSERT INTO buy_rejection_summaries (
        bucket_start, rejection_reason, setup_type, recommendation,
        evaluation_count, maximum_buy_score, latest_token_address,
        latest_pair_address, latest_context_json
      ) VALUES (
        date_trunc('hour', now()), ${input.rejectionReason}, ${input.setupType}, ${input.recommendation},
        1, ${input.buyScore}, ${input.tokenAddress}, ${input.pairAddress}, ${contextJson}::jsonb
      )
      ON CONFLICT (bucket_start, rejection_reason, setup_type, recommendation) DO UPDATE SET
        evaluation_count = buy_rejection_summaries.evaluation_count + 1,
        maximum_buy_score = GREATEST(buy_rejection_summaries.maximum_buy_score, EXCLUDED.maximum_buy_score),
        latest_token_address = EXCLUDED.latest_token_address,
        latest_pair_address = EXCLUDED.latest_pair_address,
        latest_context_json = EXCLUDED.latest_context_json,
        last_seen_at = now()
    `;
  },

  async synchronizeExecutedSellPlan(id: string, plan: BuySellPlan) {
    const planJson = JSON.stringify(plan);
    await prisma.$executeRaw`
      UPDATE buy_signals SET
        planned_stop_loss_percent = ${plan.plannedStopLossPercent},
        planned_take_profit_1_percent = ${plan.plannedTakeProfit1Percent},
        planned_take_profit_1_size_percent = ${plan.plannedTakeProfit1SizePercent},
        planned_take_profit_2_percent = ${plan.plannedTakeProfit2Percent},
        planned_take_profit_2_size_percent = ${plan.plannedTakeProfit2SizePercent},
        planned_take_profit_3_percent = ${plan.plannedTakeProfit3Percent},
        planned_take_profit_3_size_percent = ${plan.plannedTakeProfit3SizePercent},
        planned_moonbag_percent = ${plan.plannedMoonbagPercent},
        decision_context_json = jsonb_set(
          jsonb_set(COALESCE(decision_context_json, '{}'::jsonb), '{sellPlan}', ${planJson}::jsonb, true),
          '{executedSellPlan}',
          jsonb_build_object('source', 'persisted_paper_sell_plan', 'resolvedAt', now(), 'plan', ${planJson}::jsonb),
          true
        ),
        updated_at = now()
      WHERE id = ${id}::uuid
    `;
  },

  async create(evaluation: BuySignalEvaluation, options: { paperTradeStatus?: string } = {}) {
    const pair = evaluation.pair;
    const score = evaluation.scoreBreakdown;
    const wallet = evaluation.smartWallet;
    const plan = evaluation.sellPlan;
    const rows = await prisma.$queryRaw<BuySignalRecord[]>`
      INSERT INTO buy_signals (
        chain_id, token_address, pair_address, token_name, token_symbol, dex_id, dex_screener_url,
        signal_type, recommendation, buy_score, risk_level, setup_type, suggested_position_usd, status,
        rejection_reason, decision_context_json, price_usd, market_cap, fdv, liquidity_usd, volume_5m, volume_1h, volume_6h,
        volume_24h, buys_5m, sells_5m, buys_1h, sells_1h, price_change_5m, price_change_1h,
        price_change_6h, price_change_24h, pair_created_at, pair_age_minutes,
        smart_wallet_buys_15m, smart_wallet_buys_30m, smart_wallet_buys_2h,
        smart_wallet_sells_30m, smart_wallet_sells_2h, smart_wallet_net_flow_usd,
        average_smart_wallet_score, highest_smart_wallet_score, smart_wallet_confirmation_level,
        market_cap_score, liquidity_score, volume_score, transaction_score, momentum_score, pair_age_score,
        smart_wallet_score, data_quality_score, risk_penalty, planned_stop_loss_percent,
        planned_take_profit_1_percent, planned_take_profit_1_size_percent,
        planned_take_profit_2_percent, planned_take_profit_2_size_percent,
        planned_take_profit_3_percent, planned_take_profit_3_size_percent, planned_moonbag_percent,
        paper_trade_status, paper_processed_at
      )
      VALUES (
        ${pair.chainId}, ${pair.tokenAddress}, ${pair.pairAddress}, ${pair.tokenName}, ${pair.tokenSymbol},
        ${pair.dexId ?? null}, ${pair.dexScreenerUrl ?? null}, ${evaluation.signalType}, ${evaluation.recommendation},
        ${evaluation.buyScore}, ${evaluation.riskLevel}, ${evaluation.setupType}, ${evaluation.suggestedPositionUsd},
        ${evaluation.status}, ${evaluation.rejectionReason},
        ${JSON.parse(JSON.stringify({
          evaluatedAt: new Date().toISOString(),
          decision: {
            status: evaluation.status,
            recommendation: evaluation.recommendation,
            buyScore: evaluation.buyScore,
            setupType: evaluation.setupType,
            riskLevel: evaluation.riskLevel,
            suggestedPositionUsd: evaluation.suggestedPositionUsd,
            rejectionReason: evaluation.rejectionReason
          },
          reasons: evaluation.reasons,
          scoreBreakdown: evaluation.scoreBreakdown,
          marketIntelligence: evaluation.marketIntelligence,
          smartWallet: evaluation.smartWallet,
          narrative: evaluation.narrative,
          risk: evaluation.risk,
          sellPlan: evaluation.sellPlan,
          pair: evaluation.pair,
          configInputs: { pairAgeMinutes: evaluation.pairAgeMinutes },
          resolvedStrategy: evaluation.runtimeConfig
        })) as Prisma.InputJsonValue},
        ${pair.priceUsd}, ${pair.marketCap}, ${pair.fdv},
        ${pair.liquidityUsd}, ${pair.volume5m}, ${pair.volume1h}, ${pair.volume6h}, ${pair.volume24h},
        ${pair.buys5m}, ${pair.sells5m}, ${pair.buys1h}, ${pair.sells1h}, ${pair.priceChange5m},
        ${pair.priceChange1h}, ${pair.priceChange6h}, ${pair.priceChange24h}, ${pair.pairCreatedAt},
        ${evaluation.pairAgeMinutes}, ${wallet.buys15m}, ${wallet.buys30m}, ${wallet.buys2h},
        ${wallet.sells30m}, ${wallet.sells2h}, ${wallet.netFlowUsd}, ${wallet.averageWalletScore},
        ${wallet.highestWalletScore}, ${wallet.confirmationLevel}, ${score.marketCapScore}, ${score.liquidityScore},
        ${score.volumeScore}, ${score.transactionScore}, ${score.momentumScore}, ${score.pairAgeScore},
        ${score.smartWalletScore}, ${score.dataQualityScore}, ${score.riskPenalty}, ${plan.plannedStopLossPercent},
        ${plan.plannedTakeProfit1Percent}, ${plan.plannedTakeProfit1SizePercent},
        ${plan.plannedTakeProfit2Percent}, ${plan.plannedTakeProfit2SizePercent},
        ${plan.plannedTakeProfit3Percent}, ${plan.plannedTakeProfit3SizePercent}, ${plan.plannedMoonbagPercent},
        ${options.paperTradeStatus ?? "PAPER_NOT_ELIGIBLE"},
        CASE WHEN ${options.paperTradeStatus ?? "PAPER_NOT_ELIGIBLE"} = 'AWAITING_PAPER_EVALUATION' THEN NULL ELSE now() END
      )
      RETURNING ${Prisma.raw(selectBuySignal)}
    `;
    return mapBuySignal(rows[0]);
  },

  async list(filters: { recommendation?: string; minScore?: number; setupType?: string; status?: string; tokenAddress?: string; limit?: number }) {
    const rows = await prisma.$queryRawUnsafe<BuySignalRecord[]>(
      `SELECT ${selectBuySignal}
       FROM buy_signals
       WHERE ($1::text IS NULL OR recommendation = $1)
         AND ($2::int IS NULL OR buy_score >= $2)
         AND ($3::text IS NULL OR setup_type = $3)
         AND ($4::text IS NULL OR status = $4)
         AND ($5::text IS NULL OR lower(token_address) = lower($5))
       ORDER BY created_at DESC
       LIMIT $6`,
      filters.recommendation ?? null,
      filters.minScore ?? null,
      filters.setupType ?? null,
      filters.status ?? null,
      filters.tokenAddress ?? null,
      Math.min(filters.limit ?? 50, 200)
    );
    return rows.map(mapBuySignal);
  },

  async find(id: string) {
    const rows = await prisma.$queryRawUnsafe<BuySignalRecord[]>(
      `SELECT ${selectBuySignal}
       FROM buy_signals
       WHERE id = $1::uuid
       LIMIT 1`,
      id
    );
    return rows[0] ? mapBuySignal(rows[0]) : null;
  },

  async findRecentEquivalentRejection(input: {
    tokenAddress: string;
    recommendation: string;
    setupType: string;
    buyScore: number;
    rejectionReason: string | null;
    withinMinutes?: number;
    scoreTolerance?: number;
  }) {
    const rows = await prisma.$queryRawUnsafe<BuySignalRecord[]>(
      `SELECT ${selectBuySignal}
       FROM buy_signals
       WHERE lower(token_address) = lower($1)
         AND recommendation = $2
         AND setup_type = $3
         AND ABS(buy_score - $4) <= $7
         AND COALESCE(rejection_reason, '') = COALESCE($5, '')
         AND status = 'rejected'
         AND created_at >= now() - make_interval(mins => $6::int)
       ORDER BY created_at DESC
       LIMIT 1`,
      input.tokenAddress,
      input.recommendation,
      input.setupType,
      input.buyScore,
      input.rejectionReason,
      Math.max(1, Math.floor(input.withinMinutes ?? 15)),
      Math.max(0, Math.floor(input.scoreTolerance ?? 0))
    );
    return rows[0] ? mapBuySignal(rows[0]) : null;
  },

  async expireStalePending(maxAgeMinutes = 3) {
    return prisma.$executeRaw`
      UPDATE buy_signals
      SET paper_trade_status = 'PAPER_EXPIRED', paper_processed_at = now(), updated_at = now()
      WHERE paper_trade_status IN ('AWAITING_PAPER_EVALUATION', 'PAPER_EXECUTION_IN_PROGRESS', 'PAPER_EXECUTION_ERROR')
        AND created_at < now() - make_interval(mins => ${Math.max(1, Math.floor(maxAgeMinutes))}::int)
    `;
  },

  async listUnprocessedBuyNow(limit = 25, maxAgeMinutes = 3) {
    const rows = await prisma.$queryRawUnsafe<BuySignalRecord[]>(
      `SELECT ${selectBuySignal}
       FROM buy_signals
       WHERE recommendation = 'BUY_NOW'
         AND paper_trade_status = 'AWAITING_PAPER_EVALUATION'
         AND created_at >= now() - make_interval(mins => $2::int)
       ORDER BY created_at ASC
       LIMIT $1`,
      Math.min(limit, 100),
      Math.max(1, Math.floor(maxAgeMinutes))
    );
    return rows.map(mapBuySignal);
  },

  async updatePaperTradeStatus(input: { id: string; status: string; paperPositionId?: string | null }) {
    const rows = await prisma.$queryRawUnsafe<BuySignalRecord[]>(
      `UPDATE buy_signals
       SET paper_trade_status = $2,
           paper_position_id = COALESCE($3::uuid, paper_position_id),
           paper_processed_at = CASE WHEN $2 IN ('PAPER_BOUGHT', 'PAPER_REJECTED', 'PAPER_CLOSED', 'PAPER_EXPIRED', 'ERROR') THEN now() ELSE paper_processed_at END,
           updated_at = now()
       WHERE id = $1::uuid
       RETURNING ${selectBuySignal}`,
      input.id,
      input.status,
      input.paperPositionId ?? null
    );
    return rows[0] ? mapBuySignal(rows[0]) : null;
  }
};
