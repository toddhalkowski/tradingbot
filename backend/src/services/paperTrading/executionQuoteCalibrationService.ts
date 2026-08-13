import { Prisma } from "@prisma/client";
import { env } from "../../config/env.js";
import { prisma } from "../../db/client.js";
import { solanaReadClient } from "../../integrations/solanaRead/solanaReadClient.js";
import { logger } from "../../utils/logger.js";

const WSOL_MINT = "So11111111111111111111111111111111111111112";
let nextJupiterRequestAt = 0;

type PendingCalibration = {
  id: string;
  side: "BUY" | "SELL";
  tokenAddress: string;
  quoteTokenSymbol: string | null;
  requestedNotionalUsd: Prisma.Decimal;
  requestedTokenAmount: Prisma.Decimal | null;
  marketPriceUsd: Prisma.Decimal;
  priceNative: Prisma.Decimal | null;
  simulatedSlippageBps: number;
  simulatedPriceImpactBps: number;
};

type JupiterQuote = {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  priceImpactPct: string;
  routePlan?: unknown[];
  contextSlot?: number;
  error?: string;
};

function numberValue(value: Prisma.Decimal | null) {
  return value === null ? null : Number(value.toString());
}

async function claimNext() {
  const rows = await prisma.$queryRaw<PendingCalibration[]>`
    UPDATE execution_quote_calibrations
    SET status = 'IN_PROGRESS', attempted_at = now(), updated_at = now()
    WHERE id = (
      SELECT id FROM execution_quote_calibrations
      WHERE status = 'PENDING'
      ORDER BY created_at ASC
      FOR UPDATE SKIP LOCKED
      LIMIT 1
    )
    RETURNING id, side, token_address AS "tokenAddress",
      quote_token_symbol AS "quoteTokenSymbol",
      requested_notional_usd AS "requestedNotionalUsd",
      requested_token_amount AS "requestedTokenAmount",
      market_price_usd AS "marketPriceUsd", price_native AS "priceNative",
      simulated_slippage_bps AS "simulatedSlippageBps",
      simulated_price_impact_bps AS "simulatedPriceImpactBps"
  `;
  return rows[0] ?? null;
}

async function quote(inputMint: string, outputMint: string, amount: string) {
  const waitMs = Math.max(0, nextJupiterRequestAt - Date.now());
  if (waitMs) await new Promise((resolve) => setTimeout(resolve, waitMs));
  nextJupiterRequestAt = Date.now() + 2_100;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.jupiterQuoteTimeoutMs);
  const startedAt = Date.now();
  try {
    const url = new URL(env.jupiterQuoteApiUrl);
    url.searchParams.set("inputMint", inputMint);
    url.searchParams.set("outputMint", outputMint);
    url.searchParams.set("amount", amount);
    url.searchParams.set("swapMode", "ExactIn");
    url.searchParams.set("slippageBps", "100");
    const response = await fetch(url, {
      headers: env.jupiterApiKey ? { "x-api-key": env.jupiterApiKey } : undefined,
      signal: controller.signal
    });
    const body = await response.json().catch(() => ({})) as JupiterQuote;
    if (!response.ok || body.error) {
      const error = new Error(body.error ?? `Jupiter quote failed with HTTP ${response.status}`);
      Object.assign(error, { status: response.status });
      throw error;
    }
    return { body, latencyMs: Date.now() - startedAt };
  } finally {
    clearTimeout(timeout);
  }
}

async function complete(row: PendingCalibration) {
  const marketPriceUsd = numberValue(row.marketPriceUsd)!;
  const priceNative = numberValue(row.priceNative);
  const requestedNotionalUsd = numberValue(row.requestedNotionalUsd)!;
  const requestedTokenAmount = numberValue(row.requestedTokenAmount);
  if (!priceNative || priceNative <= 0 || !["SOL", "WSOL"].includes((row.quoteTokenSymbol ?? "SOL").toUpperCase())) {
    throw new Error("A SOL-denominated native price is required for quote calibration.");
  }
  const solPriceUsd = marketPriceUsd / priceNative;
  const cachedDecimals = await prisma.$queryRaw<Array<{ tokenDecimals: number }>>`
    SELECT token_decimals AS "tokenDecimals" FROM execution_quote_calibrations
    WHERE lower(token_address) = lower(${row.tokenAddress}) AND token_decimals IS NOT NULL
    ORDER BY completed_at DESC LIMIT 1
  `;
  const tokenDecimals = cachedDecimals[0]?.tokenDecimals ??
    (await solanaReadClient.getTokenSupply(row.tokenAddress, { priority: "GENERAL_ENRICHMENT" })).value.decimals;
  const tokenScale = 10 ** tokenDecimals;
  const inputMint = row.side === "BUY" ? WSOL_MINT : row.tokenAddress;
  const outputMint = row.side === "BUY" ? row.tokenAddress : WSOL_MINT;
  const inputAmountRaw = row.side === "BUY"
    ? BigInt(Math.max(1, Math.round(requestedNotionalUsd / solPriceUsd * 1e9))).toString()
    : BigInt(Math.max(1, Math.round((requestedTokenAmount ?? 0) * tokenScale))).toString();
  const result = await quote(inputMint, outputMint, inputAmountRaw);
  const outputRaw = Number(result.body.outAmount);
  if (!Number.isFinite(outputRaw) || outputRaw <= 0) throw new Error("Jupiter returned an invalid output amount.");
  const quotedFillPriceUsd = row.side === "BUY"
    ? (Number(inputAmountRaw) / 1e9 * solPriceUsd) / (outputRaw / tokenScale)
    : (outputRaw / 1e9 * solPriceUsd) / Math.max(requestedTokenAmount ?? 0, Number.EPSILON);
  const quotedEffectiveSlippageBps = Math.round((row.side === "BUY"
    ? quotedFillPriceUsd / marketPriceUsd - 1
    : 1 - quotedFillPriceUsd / marketPriceUsd) * 10_000);
  const quotedPriceImpactBps = Math.round(Number(result.body.priceImpactPct) * 10_000);
  await prisma.$executeRaw`
    UPDATE execution_quote_calibrations SET
      status = 'COMPLETED', provider = ${env.jupiterApiKey ? "JUPITER_API" : "JUPITER_KEYLESS"},
      input_mint = ${inputMint}, output_mint = ${outputMint}, input_amount_raw = ${inputAmountRaw},
      quoted_output_amount_raw = ${result.body.outAmount}, token_decimals = ${tokenDecimals},
      quoted_fill_price_usd = ${quotedFillPriceUsd},
      quoted_effective_slippage_bps = ${quotedEffectiveSlippageBps},
      quoted_price_impact_bps = ${quotedPriceImpactBps},
      slippage_error_bps = ${row.simulatedSlippageBps - quotedEffectiveSlippageBps},
      price_impact_error_bps = ${row.simulatedPriceImpactBps - quotedPriceImpactBps},
      route_count = ${result.body.routePlan?.length ?? 0},
      quote_context_slot = ${result.body.contextSlot ?? null}, quote_latency_ms = ${result.latencyMs},
      quote_json = ${JSON.stringify(result.body)}::jsonb, failure_reason = NULL,
      completed_at = now(), updated_at = now()
    WHERE id = ${row.id}::uuid
  `;
}

export const executionQuoteCalibrationService = {
  async processNext() {
    if (!env.executionQuoteCalibrationEnabled) return { status: "disabled" } as const;
    const row = await claimNext();
    if (!row) return { status: "idle" } as const;
    try {
      await complete(row);
      return { status: "completed", id: row.id } as const;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown quote-calibration error";
      const httpStatus = Number((error as { status?: number }).status ?? 0);
      const retryable = httpStatus === 429 || httpStatus >= 500 || error instanceof TypeError || error instanceof DOMException;
      await prisma.$executeRaw`
        UPDATE execution_quote_calibrations SET status = ${retryable ? "PENDING" : "UNAVAILABLE"},
          failure_reason = ${message}, updated_at = now()
        WHERE id = ${row.id}::uuid
      `;
      logger.warn("[EXECUTION_QUOTE_CALIBRATION_FAILED]", { calibrationId: row.id, retryable, error: message });
      return { status: retryable ? "retry" : "unavailable", id: row.id, reason: message } as const;
    }
  },

  async summary() {
    const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT count(*)::int total,
        count(*) FILTER (WHERE status='COMPLETED')::int completed,
        count(*) FILTER (WHERE status='PENDING')::int pending,
        count(*) FILTER (WHERE status='UNAVAILABLE')::int unavailable,
        round(avg(abs(slippage_error_bps)) FILTER (WHERE status='COMPLETED'),2)::float8 AS "meanAbsoluteSlippageErrorBps",
        round(avg(abs(price_impact_error_bps)) FILTER (WHERE status='COMPLETED'),2)::float8 AS "meanAbsoluteImpactErrorBps",
        round(avg(quote_latency_ms) FILTER (WHERE status='COMPLETED'),2)::float8 AS "averageQuoteLatencyMs",
        max(completed_at) AS "lastCompletedAt"
      FROM execution_quote_calibrations
    `;
    return rows[0];
  }
};
