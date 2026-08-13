import { prisma } from "../../db/client.js";
import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";
import type { SolanaTrackerTokenRisk } from "../../integrations/solanaTracker/solanaTrackerTypes.js";
import type { MarketIntelligence } from "../buyStrategy/marketIntelligenceService.js";
import type { BuyRiskState } from "../buyStrategy/types.js";
import { V5_LIQUIDITY_EVIDENCE_SCHEMA_VERSION } from "./v5StrategyConstants.js";

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? value as Record<string, unknown> : {};
}

function launchPlatform(pair: NormalizedDexPair) {
  const dex = String(pair.dexId ?? "").toLowerCase();
  const raw = JSON.stringify(pair.rawPayload ?? {}).toLowerCase();
  if (dex.includes("pump") || raw.includes("pump.fun") || raw.includes("pumpswap")) return "PUMPFUN_PUMPSWAP";
  if (dex.includes("raydium") || raw.includes("raydium")) return "RAYDIUM";
  if (dex.includes("meteora") || raw.includes("meteora")) return "METEORA";
  return dex ? dex.toUpperCase() : null;
}

export type V5LiquidityControlEvidence = Awaited<ReturnType<typeof buildV5LiquidityControlEvidence>>;

export async function buildV5LiquidityControlEvidence(input: {
  pair: NormalizedDexPair;
  intelligence: MarketIntelligence;
  risk?: BuyRiskState;
  onChain?: SolanaTrackerTokenRisk | null;
}) {
  const observations = await prisma.$queryRaw<Array<{
    creatorAddress: string | null; creatorConfidence: string | null;
    topHolderPercent: unknown; top10Percent: unknown; topHolderChange: unknown; top10Change: unknown;
    commonFunderClusters: number | null; connectedOwnerCount: number | null;
    signalConfidence: string | null; missingReasons: unknown; raw: unknown;
  }>>`
    SELECT creator_address AS "creatorAddress", creator_confidence AS "creatorConfidence",
      top_holder_percent AS "topHolderPercent", top_10_percent AS "top10Percent",
      top_holder_change AS "topHolderChange", top_10_change AS "top10Change",
      common_funder_clusters AS "commonFunderClusters", connected_owner_count AS "connectedOwnerCount",
      signal_confidence AS "signalConfidence", missing_reasons_json AS "missingReasons", raw_json AS raw
    FROM token_onchain_observations
    WHERE lower(token_address)=lower(${input.pair.tokenAddress})
    ORDER BY observed_at DESC LIMIT 1
  `;
  const observed = observations[0];
  const raw = object(input.onChain?.raw ?? observed?.raw);
  const topHolderPercent = input.onChain?.topHolderPercent ??
    (observed?.topHolderPercent == null ? null : Number(observed.topHolderPercent));
  const top10Percent = observed?.top10Percent == null ? null : Number(observed.top10Percent);
  const topHolderChangePercent = observed?.topHolderChange == null ? null : Number(observed.topHolderChange);
  const top10ChangePercent = observed?.top10Change == null ? null : Number(observed.top10Change);
  const creatorRisk = input.onChain?.creatorRisk ?? input.risk?.creatorRisk ?? "UNKNOWN";
  const connectedWalletRisk = input.onChain?.connectedWalletRisk ?? input.risk?.connectedWalletRisk ?? "UNKNOWN";
  const mintAuthorityEnabled = typeof raw.mintAuthority === "string" ? Boolean(raw.mintAuthority) :
    typeof raw.mintAuthority === "boolean" ? raw.mintAuthority : null;
  const freezeAuthorityEnabled = typeof raw.freezeAuthority === "string" ? Boolean(raw.freezeAuthority) :
    typeof raw.freezeAuthority === "boolean" ? raw.freezeAuthority : null;
  const liquiditySupplierAddress = typeof raw.liquiditySupplierAddress === "string"
    ? raw.liquiditySupplierAddress : null;
  const lpTokenOwnership = raw.lpTokenOwnership ?? null;
  const lpLockStatus = typeof raw.lpLockStatus === "string" ? raw.lpLockStatus : null;
  const lpBurnStatus = typeof raw.lpBurnStatus === "string" ? raw.lpBurnStatus : null;
  const singleAddressCanRemoveLiquidity = typeof raw.singleAddressCanRemoveLiquidity === "boolean"
    ? raw.singleAddressCanRemoveLiquidity : null;
  const migrationStatus = typeof raw.poolMigrationAuthority === "string"
    ? raw.poolMigrationAuthority : null;
  const creatorHoldingChangePercent = typeof raw.creatorHoldingChangePercent === "number"
    ? raw.creatorHoldingChangePercent : null;
  const creatorSellingObserved = raw.creatorSellingObserved === true;
  const preEntryLiquidityChangePercent = input.intelligence.recentLiquidityChangePercent ??
    input.intelligence.liquidityChangePercent ?? null;
  const participantClusterStatus = connectedWalletRisk === "HIGH" ? "CONFIRMED_CONNECTED_CLUSTER"
    : input.intelligence.actualUniqueParticipants5m === null ? null
      : input.intelligence.flowQuality === "suspicious" ? "SUSPICIOUS_FLOW" : "BROAD_PARTICIPATION_OBSERVED";
  const confirmedFailureReasons = [
    creatorRisk === "HIGH" ? "CONFIRMED_CREATOR_RISK" : null,
    connectedWalletRisk === "HIGH" ? "CONFIRMED_CONNECTED_WALLET_RISK" : null,
    freezeAuthorityEnabled === true ? "FREEZE_AUTHORITY_ENABLED" : null,
    mintAuthorityEnabled === true ? "MINT_AUTHORITY_ENABLED" : null,
    singleAddressCanRemoveLiquidity === true ? "SINGLE_ADDRESS_CAN_REMOVE_LIQUIDITY" : null,
    creatorSellingObserved ? "CREATOR_SELLING_OBSERVED" : null,
    topHolderPercent !== null && topHolderPercent >= 50 ? "EXTREME_TOP_HOLDER_CONCENTRATION" : null,
    top10Percent !== null && top10Percent >= 85 ? "EXTREME_TOP_TEN_CONCENTRATION" : null,
    preEntryLiquidityChangePercent !== null && preEntryLiquidityChangePercent <= -10
      ? "RAPID_CONFIRMATION_LIQUIDITY_DETERIORATION" : null
  ].filter((value): value is string => Boolean(value));
  const missingReasons = [
    liquiditySupplierAddress ? null : "LIQUIDITY_CREATOR_OR_SUPPLIER_UNAVAILABLE",
    lpTokenOwnership === null ? "LP_TOKEN_OWNERSHIP_UNAVAILABLE" : null,
    lpLockStatus === null ? "LP_LOCK_STATUS_UNAVAILABLE" : null,
    lpBurnStatus === null ? "LP_BURN_STATUS_UNAVAILABLE" : null,
    singleAddressCanRemoveLiquidity === null ? "POOL_SINGLE_CONTROLLER_STATUS_UNAVAILABLE" : null,
    topHolderPercent === null ? "TOP_HOLDER_CONCENTRATION_UNAVAILABLE" : null,
    top10ChangePercent === null ? "HOLDER_REDISTRIBUTION_UNAVAILABLE" : null,
    connectedWalletRisk === "UNKNOWN" ? "FUNDING_CONNECTIONS_UNAVAILABLE" : null,
    participantClusterStatus === null ? "PARTICIPANT_CLUSTER_UNAVAILABLE" : null
  ].filter((value): value is string => Boolean(value));
  const status = confirmedFailureReasons.length ? "CONFIRMED_FAILURE"
    : missingReasons.length ? "UNKNOWN" : "PASSED";
  return {
    schemaVersion: V5_LIQUIDITY_EVIDENCE_SCHEMA_VERSION,
    status,
    confirmedFailureReasons,
    missingReasons,
    liquiditySuppliers: liquiditySupplierAddress ? [{ address: liquiditySupplierAddress,
      confidence: String(raw.liquiditySupplierConfidence ?? "LOW") }] : null,
    singleAddressCanRemoveLiquidity,
    lpTokenOwnership,
    lpLockStatus,
    lpBurnStatus,
    migrationStatus,
    launchPlatform: launchPlatform(input.pair),
    creatorAddress: input.onChain?.creatorAddress ?? observed?.creatorAddress ?? null,
    creatorConfidence: String(raw.creatorConfidence ?? observed?.creatorConfidence ?? "UNAVAILABLE"),
    creatorRisk,
    creatorHoldingChangePercent,
    creatorSellingObserved,
    mintAuthorityEnabled,
    freezeAuthorityEnabled,
    topHolderPercent,
    top10Percent,
    topHolderChangePercent,
    top10ChangePercent,
    commonFunderClusters: observed?.commonFunderClusters ?? null,
    connectedOwnerCount: observed?.connectedOwnerCount ?? input.onChain?.connectedWalletCount ?? null,
    connectedWalletRisk,
    participantClusterStatus,
    actualUniqueParticipants5m: input.intelligence.actualUniqueParticipants5m,
    preEntryLiquidityChangePercent,
    liquiditySnapshotCount: input.intelligence.recentWindowSampleCount ?? input.intelligence.sampleCount,
    pairAgeMinutes: input.pair.pairCreatedAt
      ? Math.max(0, (Date.now() - input.pair.pairCreatedAt.getTime()) / 60_000) : null,
    signalConfidence: input.onChain ? String(object(input.onChain.raw).signalConfidence ?? "LOW")
      : observed?.signalConfidence ?? "UNAVAILABLE",
    unknownIsSafe: false,
    strategyInfluence: confirmedFailureReasons.length ? "HARD_SAFETY_REJECTION"
      : status === "UNKNOWN" ? "FIVE_DOLLAR_UNCERTAINTY_CAP" : "SUPPORTING_EVIDENCE"
  } as const;
}
