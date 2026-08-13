import { env } from "../../config/env.js";
import { solanaReadClient } from "../../integrations/solanaRead/solanaReadClient.js";
import type { SolanaTrackerTokenRisk } from "../../integrations/solanaTracker/solanaTrackerTypes.js";
import { runtimeSafetyService } from "../runtimeSafetyService.js";
import { heliusWalletIntelligenceService } from "../heliusWalletIntelligenceService.js";
import { prisma } from "../../db/client.js";

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? value as Record<string, unknown> : {};
}

const cache = new Map<string, { expiresAt: number; value: SolanaTrackerTokenRisk | null }>();
const SUCCESS_CACHE_MS = 30 * 60_000;
const FAILURE_COOLDOWN_MS = 15 * 60_000;

function accountKey(row: string | { pubkey?: string }) { return typeof row === "string" ? row : row.pubkey; }

async function persistUnavailableObservation(tokenAddress: string, reason: string, error?: unknown) {
  const raw = {
    source: `${solanaReadClient.providerName()}_rpc_budgeted`,
    collectionStatus: reason === "BUDGET_BLOCKED" ? "BUDGET_BLOCKED" : "FAILED",
    error: error instanceof Error ? error.message.slice(0, 300) : error ? String(error).slice(0, 300) : null
  };
  await prisma.$executeRaw`
    INSERT INTO token_onchain_observations (
      token_address, creator_confidence, signal_confidence, missing_reasons_json, raw_json
    ) VALUES (
      ${tokenAddress}, 'UNAVAILABLE', 'UNAVAILABLE', ${JSON.stringify([reason])}::jsonb,
      ${JSON.stringify(raw)}::jsonb
    )
  `;
}

async function reconstructMintCreator(tokenAddress: string) {
  let before: string | undefined;
  let oldest: Awaited<ReturnType<typeof solanaReadClient.getSignaturesForAddress>>[number] | undefined;
  let exhausted = false;
  for (let page = 0; page < 3; page += 1) {
    const rows = await solanaReadClient.getSignaturesForAddress(tokenAddress, { limit: 1000, before, priority: "ENTRY_CANDIDATE" });
    if (!rows.length) { exhausted = true; break; }
    oldest = rows.at(-1);
    if (rows.length < 1000) { exhausted = true; break; }
    before = oldest?.signature;
  }
  if (!oldest || !exhausted) return { address: null, method: "mint_history_truncated", confidence: "LOW" as const };
  const tx = await solanaReadClient.getTransaction(oldest.signature, { priority: "ENTRY_CANDIDATE" });
  const initializationSeen = (tx?.meta?.logMessages ?? []).some((log) => /initializeMint/i.test(log));
  const signers = (tx?.transaction?.message?.accountKeys ?? [])
    .filter((row) => typeof row !== "string" && row.signer).map(accountKey).filter((row): row is string => Boolean(row));
  return initializationSeen && signers[0]
    ? { address: signers[0], method: "mint_initialization_fee_payer", confidence: "HIGH" as const }
    : { address: signers[0] ?? null, method: "oldest_mint_signature_fee_payer", confidence: signers[0] ? "MEDIUM" as const : "LOW" as const };
}

export const onChainOwnershipRiskService = {
  async inspect(tokenAddress: string, pairAddress?: string | null): Promise<SolanaTrackerTokenRisk | null> {
    if (!solanaReadClient.isConfigured()) return null;
    const key = `${tokenAddress.toLowerCase()}:${pairAddress?.toLowerCase() ?? "no-pair"}`;
    const cached = cache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      await runtimeSafetyService.providerCacheHit("onchain-ownership-risk").catch(() => undefined);
      return cached.value;
    }
    const reserved = await runtimeSafetyService.reserveProviderRequest(
      "onchain-ownership-risk",
      env.onChainRiskMaxRequestsPerDay,
      "ENTRY_CANDIDATE"
    );
    if (!reserved) {
      await persistUnavailableObservation(tokenAddress, "BUDGET_BLOCKED").catch(() => undefined);
      return null;
    }
    try {
      const [supplyResult, largestResult, mintResult] = await Promise.all([
        solanaReadClient.getTokenSupply(tokenAddress, { priority: "ENTRY_CANDIDATE" }),
        solanaReadClient.getTokenLargestAccounts(tokenAddress, { priority: "ENTRY_CANDIDATE" }),
        solanaReadClient.getParsedAccount(tokenAddress, { priority: "ENTRY_CANDIDATE" })
      ]);
      const supply = Number(supplyResult.value.amount);
      if (!Number.isFinite(supply) || supply <= 0) {
        await persistUnavailableObservation(tokenAddress, "INVALID_OR_ZERO_TOKEN_SUPPLY").catch(() => undefined);
        return null;
      }
      const largest = largestResult.value.slice(0, 20);
      const accountResult = largest.length
        ? await solanaReadClient.getMultipleParsedAccounts(largest.map((row) => row.address), { priority: "ENTRY_CANDIDATE" })
        : { value: [] };
      const ownerAmounts = new Map<string, number>();
      const ownerAccountCounts = new Map<string, number>();
      accountResult.value.forEach((account, index) => {
        const info = object(object(object(account).data).parsed).info;
        const owner = String(object(info).owner ?? "");
        if (!owner) return;
        ownerAmounts.set(owner, (ownerAmounts.get(owner) ?? 0) + Number(largest[index]?.amount ?? 0));
        ownerAccountCounts.set(owner, (ownerAccountCounts.get(owner) ?? 0) + 1);
      });
      const ownerPercentages = [...ownerAmounts.entries()]
        .map(([owner, amount]) => ({ owner, percent: amount / supply * 100 }))
        .sort((a, b) => b.percent - a.percent);
      const topHolderPercent = ownerPercentages[0]?.percent ?? null;
      const top10Percent = ownerPercentages.slice(0, 10).reduce((sum, row) => sum + row.percent, 0);
      const mintInfo = object(object(object(object(mintResult.value).data).parsed).info);
      const mintAuthority = typeof mintInfo.mintAuthority === "string" ? mintInfo.mintAuthority : null;
      const freezeAuthority = typeof mintInfo.freezeAuthority === "string" ? mintInfo.freezeAuthority : null;
      const [creator, liquiditySupplier] = await Promise.all([
        reconstructMintCreator(tokenAddress).catch(() => ({ address: null, method: "unavailable", confidence: "LOW" as const })),
        pairAddress
          ? reconstructMintCreator(pairAddress).catch(() => ({ address: null, method: "unavailable", confidence: "LOW" as const }))
          : Promise.resolve({ address: null, method: "pair_address_unavailable", confidence: "LOW" as const })
      ]);
      const creatorHoldingPercent = creator.address
        ? ownerPercentages.find((row) => row.owner === creator.address)?.percent ?? 0
        : null;
      const fundingSources = await Promise.all(ownerPercentages.slice(0, 3)
        .map((row) => heliusWalletIntelligenceService.fundingSource(row.owner)));
      const eligibleFunding = fundingSources.filter((row) => row.status === "FOUND" && row.funder &&
        !/exchange|protocol|bridge|validator/i.test(row.funderType ?? ""));
      const fundingGroups = new Map<string, typeof eligibleFunding>();
      for (const row of eligibleFunding) fundingGroups.set(row.funder!, [...(fundingGroups.get(row.funder!) ?? []), row]);
      const connectedGroups = [...fundingGroups.values()].filter((rows) => {
        if (rows.length < 2) return false;
        const times = rows.map((row) => row.fundedAt ? new Date(row.fundedAt).getTime() : NaN).filter(Number.isFinite);
        return times.length === rows.length && Math.max(...times) - Math.min(...times) <= 60 * 60_000;
      });
      const connectedOwners = new Set(connectedGroups.flat().map((row) => row.wallet));
      const connectedWalletCount = fundingSources.some((row) => row.status === "UNAVAILABLE") ? null : connectedOwners.size;
      const connectedWalletPercent = connectedWalletCount === null ? null : ownerPercentages
        .filter((row) => connectedOwners.has(row.owner)).reduce((sum, row) => sum + row.percent, 0);
      const missingReasons = [
        creator.address ? null : "CREATOR_PROVENANCE_UNAVAILABLE",
        liquiditySupplier.address ? null : "INITIAL_LIQUIDITY_SUPPLIER_UNAVAILABLE",
        "LP_TOKEN_OWNERSHIP_UNAVAILABLE",
        "LP_LOCK_STATUS_UNAVAILABLE",
        "LP_BURN_STATUS_UNAVAILABLE",
        "POOL_SINGLE_CONTROLLER_STATUS_UNAVAILABLE",
        "POOL_MIGRATION_AUTHORITY_UNAVAILABLE",
        ownerAmounts.size < 10 ? "TOP_OWNER_SAMPLE_INCOMPLETE" : null,
        fundingSources.some((row) => row.status === "UNAVAILABLE") ? "FUNDING_SOURCE_UNAVAILABLE" : null,
        fundingSources.length < 3 ? "INSUFFICIENT_FUNDING_SAMPLE" : null
      ].filter((row): row is string => Boolean(row));
      const signalConfidence = missingReasons.length === 0 && creator.confidence === "HIGH" ? "HIGH"
        : creator.address && fundingSources.filter((row) => row.status !== "UNAVAILABLE").length >= 2 ? "MEDIUM" : "LOW";
      const risks = [
        mintAuthority ? "Mint authority remains enabled." : null,
        freezeAuthority ? "Freeze authority remains enabled." : null,
        topHolderPercent !== null && topHolderPercent >= 20 ? "Top holder concentration is high." : null,
        top10Percent >= 50 ? "Top-owner concentration is high." : null,
        connectedWalletPercent !== null && connectedWalletPercent >= 10 ? "Large holders share a verified funding source and close funding times." : null
      ].filter((value): value is string => Boolean(value));
      const value: SolanaTrackerTokenRisk = {
        riskScore: Math.min(100,
          (mintAuthority ? 25 : 0) + (freezeAuthority ? 35 : 0) +
          Math.min(40, Math.round(top10Percent * 0.6))),
        rugged: null,
        risks,
        holderCount: null,
        topHolderPercent,
        creatorAddress: creator.address,
        creatorHoldingPercent,
        creatorRisk: freezeAuthority || (creatorHoldingPercent ?? 0) >= 10
          ? "HIGH" : creator.address ? "LOW" : "UNKNOWN",
        connectedWalletCount,
        connectedWalletPercent,
        connectedWalletRisk: connectedWalletPercent === null || connectedWalletCount === null ? "UNKNOWN"
          : connectedWalletPercent >= 20 || connectedWalletCount >= 3
          ? "HIGH" : connectedWalletPercent >= 10 || connectedWalletCount >= 2 ? "ELEVATED" : "LOW",
        raw: {
          source: `${solanaReadClient.providerName()}_rpc_budgeted`,
          methodology: "parsed owner concentration plus creator provenance and Helius funding-source timing",
          topOwnersObserved: ownerAmounts.size,
          top10Percent,
          freezeAuthority,
          mintAuthority,
          creatorMethod: creator.method,
          creatorConfidence: creator.confidence,
          creatorHoldingPercent,
          liquiditySupplierAddress: liquiditySupplier.address,
          liquiditySupplierMethod: liquiditySupplier.method,
          liquiditySupplierConfidence: liquiditySupplier.confidence,
          lpTokenOwnership: null,
          lpLockStatus: null,
          lpBurnStatus: null,
          singleAddressCanRemoveLiquidity: null,
          poolMigrationAuthority: null,
          fundingSources,
          commonFunderClusters: connectedGroups.length,
          signalConfidence,
          missingReasons
        }
      };
      const previous = await prisma.$queryRaw<Array<{ topHolderPercent: unknown; top10Percent: unknown; raw: unknown }>>`
        SELECT top_holder_percent AS "topHolderPercent", top_10_percent AS "top10Percent", raw_json AS raw
        FROM token_onchain_observations WHERE lower(token_address) = lower(${tokenAddress})
        ORDER BY observed_at DESC LIMIT 1
      `;
      const previousTop = previous[0]?.topHolderPercent === null || previous[0]?.topHolderPercent === undefined ? null : Number(previous[0].topHolderPercent);
      const previousTop10 = previous[0]?.top10Percent === null || previous[0]?.top10Percent === undefined ? null : Number(previous[0].top10Percent);
      const previousRaw = object(previous[0]?.raw);
      const previousCreatorHolding = typeof previousRaw.creatorHoldingPercent === "number"
        ? previousRaw.creatorHoldingPercent : null;
      const creatorHoldingChangePercent = previousCreatorHolding === null || creatorHoldingPercent === null
        ? null : creatorHoldingPercent - previousCreatorHolding;
      Object.assign(value.raw as Record<string, unknown>, {
        creatorHoldingChangePercent,
        creatorSellingObserved: creatorHoldingChangePercent !== null && creatorHoldingChangePercent <= -1
      });
      await prisma.$executeRaw`
        INSERT INTO token_onchain_observations (token_address, creator_address, creator_method, creator_confidence,
          top_holder_percent, top_10_percent, top_holder_change, top_10_change, common_funder_clusters,
          connected_owner_count, signal_confidence, missing_reasons_json, raw_json)
        VALUES (${tokenAddress}, ${creator.address}, ${creator.method}, ${creator.confidence}, ${topHolderPercent}, ${top10Percent},
          ${previousTop === null || topHolderPercent === null ? null : topHolderPercent - previousTop},
          ${previousTop10 === null ? null : top10Percent - previousTop10}, ${connectedGroups.length}, ${connectedWalletCount},
          ${signalConfidence}, ${JSON.stringify(missingReasons)}::jsonb, ${JSON.stringify(value.raw ?? {})}::jsonb)
      `;
      cache.set(key, { expiresAt: Date.now() + SUCCESS_CACHE_MS, value });
      return value;
    } catch (error) {
      await runtimeSafetyService.providerError("onchain-ownership-risk", error).catch(() => undefined);
      await persistUnavailableObservation(tokenAddress, "OWNERSHIP_COLLECTION_FAILED", error).catch(() => undefined);
      cache.set(key, { expiresAt: Date.now() + FAILURE_COOLDOWN_MS, value: null });
      return null;
    }
  }
};
