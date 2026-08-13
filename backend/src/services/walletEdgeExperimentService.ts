import { prisma } from "../db/client.js";
import { dexScreenerClient } from "../integrations/dexScreener/dexScreenerClient.js";
import { estimateCallNetReturn } from "./x/xCallExecutionCostService.js";

export const WALLET_EDGE_VERSION = "prospective-wallet-edge-v1";
const HORIZONS = [
  { key: "5m", minutes: 5 }, { key: "15m", minutes: 15 }, { key: "1h", minutes: 60 },
  { key: "6h", minutes: 360 }, { key: "24h", minutes: 1_440 }
] as const;

type DueCall = {
  id: string; tokenAddress: string; signalAt: Date; entryPriceUsd: unknown;
  entryLiquidityUsd: unknown; return5m: unknown; return15m: unknown; return1h: unknown;
  return6h: unknown; return24h: unknown; maxGain: unknown; maxDrawdown: unknown;
};

function n(value: unknown) { return value === null || value === undefined ? null : Number(String(value)); }

export function classifyWalletEvidence(input: {
  measuredCalls: number; uniqueTokens: number; medianNet1h: number | null;
  severeLossRate: number; adequateExitRate: number; reliableDetectionRate: number;
}) {
  if (input.measuredCalls < 10 || input.uniqueTokens < 5) return { eligible: false, status: "LEARNING", reason: "Needs 10 measured calls across five tokens." } as const;
  if (input.reliableDetectionRate < 0.8) return { eligible: false, status: "LOW_DATA_QUALITY", reason: "Timely detection coverage is below 80%." } as const;
  if ((input.medianNet1h ?? -Infinity) <= 0) return { eligible: false, status: "NO_EDGE", reason: "Median one-hour return after costs is not positive." } as const;
  if (input.severeLossRate > 0.2) return { eligible: false, status: "EXCESSIVE_DOWNSIDE", reason: "Severe-loss rate exceeds 20%." } as const;
  if (input.adequateExitRate < 0.8) return { eligible: false, status: "POOR_EXIT_LIQUIDITY", reason: "Adequate one-hour exit liquidity is below 80%." } as const;
  return { eligible: true, status: "PROVISIONALLY_USEFUL", reason: "Prospective profitability, timing and liquidity gates passed; manual approval still required." } as const;
}

export const walletEdgeExperimentService = {
  async register(input: {
    walletEventId: string; walletId: string; walletAddress: string; walletState: string;
    tokenAddress: string; pairAddress: string | null; signalAt: Date; detectedAt: Date;
    parserConfidence: number; priceUsd: number | null; liquidityUsd: number | null; marketCapUsd: number | null;
  }) {
    if (input.parserConfidence < 80 || !input.priceUsd || input.priceUsd <= 0) return { registered: false, reason: "insufficient exact swap/market anchor" };
    await prisma.$executeRaw`
      INSERT INTO wallet_edge_calls(wallet_event_id,wallet_id,wallet_address,wallet_state_at_signal,
        token_address,pair_address,signal_at,detected_at,detection_latency_seconds,parser_confidence,
        entry_price_usd,entry_liquidity_usd,entry_market_cap_usd,cohort_version,strategy_influence_allowed)
      VALUES (${input.walletEventId}::uuid,${input.walletId}::uuid,${input.walletAddress},${input.walletState},
        ${input.tokenAddress},${input.pairAddress},${input.signalAt},${input.detectedAt},
        ${Math.max(0, Math.round((input.detectedAt.getTime()-input.signalAt.getTime())/1000))},${input.parserConfidence},
        ${input.priceUsd},${input.liquidityUsd},${input.marketCapUsd},${WALLET_EDGE_VERSION},false)
      ON CONFLICT (wallet_event_id) DO NOTHING
    `;
    return { registered: true, evidenceOnly: true };
  },

  async evaluateDue(limit = 30) {
    const rows = await prisma.$queryRaw<DueCall[]>`
      SELECT id,token_address AS "tokenAddress",signal_at AS "signalAt",entry_price_usd AS "entryPriceUsd",
        entry_liquidity_usd AS "entryLiquidityUsd",return_5m_percent AS "return5m",
        return_15m_percent AS "return15m",return_1h_percent AS "return1h",return_6h_percent AS "return6h",
        return_24h_percent AS "return24h",max_gain_percent AS "maxGain",max_drawdown_percent AS "maxDrawdown"
      FROM wallet_edge_calls WHERE cohort_version=${WALLET_EDGE_VERSION} AND measurement_status <> 'COMPLETE'
        AND signal_at <= now() - interval '5 minutes' ORDER BY signal_at ASC LIMIT ${limit}
    `;
    let updated = 0;
    for (const row of rows) {
      const pair = await dexScreenerClient.enrichToken("solana", row.tokenAddress).catch(() => null);
      if (!pair?.priceUsd || pair.priceUsd <= 0) continue;
      const ageMinutes = (Date.now() - row.signalAt.getTime()) / 60_000;
      const due = HORIZONS.filter((h) => ageMinutes >= h.minutes && n(row[`return${h.key === "5m" ? "5m" : h.key === "15m" ? "15m" : h.key === "1h" ? "1h" : h.key === "6h" ? "6h" : "24h"}` as keyof DueCall]) === null);
      if (!due.length) continue;
      const gross = ((pair.priceUsd / Math.max(n(row.entryPriceUsd) ?? pair.priceUsd, 1e-12)) - 1) * 100;
      const execution = estimateCallNetReturn({ grossReturnPercent: gross, entryLiquidityUsd: n(row.entryLiquidityUsd), exitLiquidityUsd: pair.liquidityUsd, positionUsd: 10 });
      const values = Object.fromEntries(due.map((h) => [h.key, { gross, net: execution.netReturnPercent }]));
      const maxGain = Math.max(n(row.maxGain) ?? -Infinity, gross);
      const maxDrawdown = Math.min(n(row.maxDrawdown) ?? Infinity, gross);
      await prisma.$executeRaw`
        UPDATE wallet_edge_calls SET
          return_5m_percent=COALESCE(return_5m_percent,${values["5m"]?.gross ?? null}),
          net_return_5m_percent=COALESCE(net_return_5m_percent,${values["5m"]?.net ?? null}),
          return_15m_percent=COALESCE(return_15m_percent,${values["15m"]?.gross ?? null}),
          net_return_15m_percent=COALESCE(net_return_15m_percent,${values["15m"]?.net ?? null}),
          return_1h_percent=COALESCE(return_1h_percent,${values["1h"]?.gross ?? null}),
          net_return_1h_percent=COALESCE(net_return_1h_percent,${values["1h"]?.net ?? null}),
          return_6h_percent=COALESCE(return_6h_percent,${values["6h"]?.gross ?? null}),
          net_return_6h_percent=COALESCE(net_return_6h_percent,${values["6h"]?.net ?? null}),
          return_24h_percent=COALESCE(return_24h_percent,${values["24h"]?.gross ?? null}),
          net_return_24h_percent=COALESCE(net_return_24h_percent,${values["24h"]?.net ?? null}),
          max_gain_percent=${Number.isFinite(maxGain) ? maxGain : null},max_drawdown_percent=${Number.isFinite(maxDrawdown) ? maxDrawdown : null},
          exit_liquidity_sufficient_1h=CASE WHEN ${values["1h"] ? true : false} THEN ${execution.exitLiquiditySufficient} ELSE exit_liquidity_sufficient_1h END,
          measurement_status=CASE WHEN ${ageMinutes >= 1_440} THEN 'COMPLETE' ELSE 'PARTIAL' END,
          timing_classification=CASE WHEN ${ageMinutes >= 60} THEN
            CASE WHEN detection_latency_seconds <= 300 AND ${gross} > 10 THEN 'EARLY_PROFITABLE'
              WHEN ${gross} <= -30 THEN 'RUG_OR_SEVERE_LOSS' WHEN detection_latency_seconds > 900 THEN 'LATE_DETECTION'
              ELSE 'BREAKOUT_CONFIRMATION' END ELSE timing_classification END,updated_at=now()
        WHERE id=${row.id}::uuid
      `;
      updated += 1;
    }
    return { evaluated: rows.length, updated, evidenceOnly: true };
  },

  async summary() {
    const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT wallet_id AS "walletId",max(wallet_address) AS "walletAddress",count(*)::int AS "signals",
        count(*) FILTER (WHERE net_return_1h_percent IS NOT NULL)::int AS "measuredCalls",
        count(DISTINCT token_address) FILTER (WHERE net_return_1h_percent IS NOT NULL)::int AS "uniqueTokens",
        percentile_cont(0.5) WITHIN GROUP (ORDER BY net_return_1h_percent) FILTER (WHERE net_return_1h_percent IS NOT NULL)::float8 AS "medianNet1h",
        count(*) FILTER (WHERE max_drawdown_percent <= -50)::float8/NULLIF(count(*) FILTER (WHERE max_drawdown_percent IS NOT NULL),0) AS "severeLossRate",
        count(*) FILTER (WHERE exit_liquidity_sufficient_1h)::float8/NULLIF(count(*) FILTER (WHERE exit_liquidity_sufficient_1h IS NOT NULL),0) AS "adequateExitRate",
        count(*) FILTER (WHERE detection_latency_seconds <= 900)::float8/NULLIF(count(*),0) AS "reliableDetectionRate"
      FROM wallet_edge_calls WHERE cohort_version=${WALLET_EDGE_VERSION} GROUP BY wallet_id ORDER BY "measuredCalls" DESC
    `;
    return rows.map((row) => ({ ...row, classification: classifyWalletEvidence({
      measuredCalls:Number(row.measuredCalls),uniqueTokens:Number(row.uniqueTokens),medianNet1h:row.medianNet1h===null?null:Number(row.medianNet1h),
      severeLossRate:Number(row.severeLossRate??0),adequateExitRate:Number(row.adequateExitRate??0),reliableDetectionRate:Number(row.reliableDetectionRate??0)
    }) }));
  }
};
