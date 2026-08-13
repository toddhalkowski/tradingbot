import { solanaReadClient } from "../../integrations/solanaRead/solanaReadClient.js";
import { runtimeSafetyService } from "../runtimeSafetyService.js";
import { env } from "../../config/env.js";

export type ActualParticipantObservation = {
  uniqueParticipants5m: number | null;
  uniqueBuyers5m: number | null;
  uniqueSellers5m: number | null;
  rawUniqueParticipants5m: number | null;
  rawUniqueBuyers5m: number | null;
  rawUniqueSellers5m: number | null;
  largestBuyerShare: number | null;
  largestSellerShare: number | null;
  buyerConcentrationHhi: number | null;
  sellerConcentrationHhi: number | null;
  sampledTransactions: number;
  sampledAddress: string | null;
  sampledAddressType: "PAIR" | "TOKEN_MINT" | null;
  addressTransactionCount: number;
  oldestTransactionAt: string | null;
  coveredSeconds5m: number;
  coveragePercent5m: number;
  skippedTransactions: number;
  paginationTruncated: boolean;
  confidence: "HIGH" | "MEDIUM" | "LOW" | "UNAVAILABLE";
  missingReasons: string[];
  source: "helius_swap_confirmed_deltas" | "unavailable";
  observedAt: string;
};

const cache = new Map<string, { expiresAt: number; value: ActualParticipantObservation }>();
const SUCCESS_CACHE_MS = 5 * 60_000;
const FAILURE_COOLDOWN_MS = 15 * 60_000;
let inspectionBudgetDate = "";
let inspectionsToday = 0;

function unavailable(now: number): ActualParticipantObservation {
  return { uniqueParticipants5m: null, uniqueBuyers5m: null, uniqueSellers5m: null,
    rawUniqueParticipants5m: null, rawUniqueBuyers5m: null, rawUniqueSellers5m: null,
    largestBuyerShare: null, largestSellerShare: null, buyerConcentrationHhi: null,
    sellerConcentrationHhi: null, sampledTransactions: 0, sampledAddress: null,
    sampledAddressType: null, addressTransactionCount: 0, oldestTransactionAt: null, coveredSeconds5m: 0,
    coveragePercent5m: 0, skippedTransactions: 0, paginationTruncated: false,
    confidence: "UNAVAILABLE", missingReasons: ["PROVIDER_OR_BUDGET_UNAVAILABLE"], source: "unavailable",
    observedAt: new Date(now).toISOString() };
}

function tokenOwnerDeltas(transaction: Awaited<ReturnType<typeof solanaReadClient.getTransaction>>, tokenAddress: string) {
  const deltas = new Map<string, number>();
  for (const row of transaction?.meta?.preTokenBalances ?? []) {
    if (row.mint !== tokenAddress || !row.owner) continue;
    deltas.set(row.owner, (deltas.get(row.owner) ?? 0) - Number(row.uiTokenAmount?.uiAmountString ?? row.uiTokenAmount?.uiAmount ?? 0));
  }
  for (const row of transaction?.meta?.postTokenBalances ?? []) {
    if (row.mint !== tokenAddress || !row.owner) continue;
    deltas.set(row.owner, (deltas.get(row.owner) ?? 0) + Number(row.uiTokenAmount?.uiAmountString ?? row.uiTokenAmount?.uiAmount ?? 0));
  }
  return [...deltas.entries()].filter(([, delta]) => Number.isFinite(delta) && Math.abs(delta) > 0);
}

function accountKey(row: string | { pubkey?: string }) {
  return typeof row === "string" ? row : row.pubkey;
}

function signerSet(transaction: Awaited<ReturnType<typeof solanaReadClient.getTransaction>>) {
  return new Set((transaction?.transaction?.message?.accountKeys ?? [])
    .filter((row) => typeof row !== "string" && row.signer)
    .map(accountKey).filter((row): row is string => Boolean(row)));
}

function solDelta(transaction: Awaited<ReturnType<typeof solanaReadClient.getTransaction>>, owner: string) {
  const keys = transaction?.transaction?.message?.accountKeys ?? [];
  const index = keys.findIndex((row) => accountKey(row) === owner);
  if (index < 0) return 0;
  return ((transaction?.meta?.postBalances?.[index] ?? 0) - (transaction?.meta?.preBalances?.[index] ?? 0)) / 1e9;
}

function otherTokenDelta(transaction: Awaited<ReturnType<typeof solanaReadClient.getTransaction>>, owner: string, tokenAddress: string) {
  let delta = 0;
  for (const row of transaction?.meta?.preTokenBalances ?? []) {
    if (row.owner !== owner || row.mint === tokenAddress) continue;
    delta -= Number(row.uiTokenAmount?.uiAmountString ?? row.uiTokenAmount?.uiAmount ?? 0);
  }
  for (const row of transaction?.meta?.postTokenBalances ?? []) {
    if (row.owner !== owner || row.mint === tokenAddress) continue;
    delta += Number(row.uiTokenAmount?.uiAmountString ?? row.uiTokenAmount?.uiAmount ?? 0);
  }
  return delta;
}

function isSwap(transaction: Awaited<ReturnType<typeof solanaReadClient.getTransaction>>) {
  if (!transaction || transaction.meta?.err) return false;
  const logs = transaction.meta?.logMessages ?? [];
  if (logs.some((log) => /instruction:\s*(swap|route)|jupiter|raydium|orca|meteora|pump/i.test(log))) return true;
  return false;
}

function concentration(values: number[]) {
  const total = values.reduce((sum, value) => sum + value, 0);
  if (total <= 0) return { largestShare: null, hhi: null };
  const shares = values.map((value) => value / total);
  return { largestShare: Math.max(...shares), hhi: shares.reduce((sum, share) => sum + share ** 2, 0) };
}

export const actualParticipantService = {
  async inspect(pairAddress: string, tokenAddress: string, now = Date.now()): Promise<ActualParticipantObservation> {
    const key = pairAddress.toLowerCase();
    const cached = cache.get(key);
    if (cached && cached.expiresAt > now) {
      await runtimeSafetyService.providerCacheHit("onchain-participants").catch(() => undefined);
      return cached.value;
    }
    if (!solanaReadClient.isConfigured()) {
      return unavailable(now);
    }
    const today = new Date(now).toISOString().slice(0, 10);
    if (inspectionBudgetDate !== today) { inspectionBudgetDate = today; inspectionsToday = 0; }
    if (inspectionsToday >= env.participantAnalysisMaxPerDay) return unavailable(now);
    inspectionsToday += 1;
    try {
      const cutoffSeconds = Math.floor((now - 5 * 60_000) / 1000);
      const firstPage = async (address: string) => {
        const rows = await solanaReadClient.getSignaturesForAddress(address, {
          limit: 20,
          priority: "ENTRY_CANDIDATE"
        });
        return {
          address,
          rows,
          recent: rows.filter((row) => !row.err && (row.blockTime ?? 0) >= cutoffSeconds)
        };
      };
      const extendWindow = async (seed: Awaited<ReturnType<typeof firstPage>>) => {
        const signatures = [...seed.recent];
        let rows = seed.rows;
        let paginationTruncated = false;
        let totalRows = rows.length;
        for (let page = 1; page < 3; page += 1) {
          const oldest = rows.at(-1);
          if (rows.length < 20 || (oldest?.blockTime ?? 0) < cutoffSeconds) break;
          rows = await solanaReadClient.getSignaturesForAddress(seed.address, {
            limit: 20,
            before: oldest?.signature,
            priority: "ENTRY_CANDIDATE"
          });
          totalRows += rows.length;
          signatures.push(...rows.filter((row) => !row.err && (row.blockTime ?? 0) >= cutoffSeconds));
          const pageOldest = rows.at(-1);
          paginationTruncated = page === 2 && rows.length === 20 &&
            (pageOldest?.blockTime ?? 0) >= cutoffSeconds;
        }
        return { signatures, paginationTruncated, totalRows };
      };
      const pairSeed = await firstPage(pairAddress);
      const mintSeed = tokenAddress.toLowerCase() === pairAddress.toLowerCase()
        ? pairSeed : await firstPage(tokenAddress);
      // Choose the identity that actually covers more of the current five-minute
      // market window. This is more reliable than falling back only when the pair
      // happens to have fewer than three signatures.
      const pairOldest = pairSeed.recent.at(-1)?.blockTime ?? Math.floor(now / 1000);
      const mintOldest = mintSeed.recent.at(-1)?.blockTime ?? Math.floor(now / 1000);
      const pairScore = pairSeed.recent.length * 10 + Math.min(300, Math.floor(now / 1000) - pairOldest);
      const mintScore = mintSeed.recent.length * 10 + Math.min(300, Math.floor(now / 1000) - mintOldest);
      const selectedSeed = mintScore > pairScore ? mintSeed : pairSeed;
      const sampledAddress = selectedSeed.address;
      const sampledAddressType: "PAIR" | "TOKEN_MINT" =
        sampledAddress.toLowerCase() === tokenAddress.toLowerCase() ? "TOKEN_MINT" : "PAIR";
      const window = await extendWindow(selectedSeed);
      const { signatures, paginationTruncated, totalRows } = window;
      const transactions = await Promise.all(
        signatures.map((row) => solanaReadClient.getTransaction(row.signature, { priority: "ENTRY_CANDIDATE" }).catch(() => null))
      );
      const buyers = new Map<string, number>();
      const sellers = new Map<string, number>();
      let skippedTransactions = 0;
      let confirmedSwapTransactions = 0;
      let swapTransactionsWithTokenDeltas = 0;
      let swapTransactionsWithSignerOwnerMatch = 0;
      for (const transaction of transactions) {
        if (!isSwap(transaction)) { skippedTransactions += 1; continue; }
        confirmedSwapTransactions += 1;
        const signers = signerSet(transaction);
        const ownerDeltas = tokenOwnerDeltas(transaction, tokenAddress);
        if (ownerDeltas.length > 0) swapTransactionsWithTokenDeltas += 1;
        let classified = false;
        for (const [owner, delta] of ownerDeltas) {
          if (!signers.has(owner)) continue; // excludes AMM vaults, pool authorities, and passive token accounts
          swapTransactionsWithSignerOwnerMatch += 1;
          const quoteDelta = otherTokenDelta(transaction, owner, tokenAddress);
          const nativeDelta = solDelta(transaction, owner);
          const confirmedBuy = delta > 0 && (nativeDelta < -0.000001 || quoteDelta < 0);
          const confirmedSell = delta < 0 && (nativeDelta > 0.000001 || quoteDelta > 0);
          if (!confirmedBuy && !confirmedSell) continue;
          const target = delta > 0 ? buyers : sellers;
          target.set(owner, (target.get(owner) ?? 0) + Math.abs(delta));
          classified = true;
        }
        if (!classified) skippedTransactions += 1;
      }
      const participants = new Set([...buyers.keys(), ...sellers.keys()]);
      const buyerStats = concentration([...buyers.values()]);
      const sellerStats = concentration([...sellers.values()]);
      const oldestBlockTime = signatures.reduce<number | null>((oldest, row) =>
        row.blockTime === null || row.blockTime === undefined ? oldest : Math.min(oldest ?? row.blockTime, row.blockTime), null);
      const coverageSeconds = oldestBlockTime === null ? 0 : Math.max(0, Math.floor(now / 1000) - oldestBlockTime);
      const coveragePercent5m = Math.min(100, Math.round((coverageSeconds / 300) * 100));
      const classifiedCount = Math.max(0, transactions.filter(Boolean).length - skippedTransactions);
      const confidence = coveragePercent5m >= 90 && classifiedCount >= 10 && !paginationTruncated ? "HIGH"
        : coveragePercent5m >= 50 && classifiedCount >= 3 ? "MEDIUM" : "LOW";
      const missingReasons = [
        coveragePercent5m < 90 ? "WINDOW_TOO_SHORT" : null,
        signatures.length < 3 ? "ADDRESS_INSUFFICIENT_TRANSACTIONS" : null,
        confirmedSwapTransactions === 0 ? "NO_CONFIRMED_SWAPS" : null,
        confirmedSwapTransactions > 0 && swapTransactionsWithTokenDeltas === 0
          ? "TOKEN_OWNER_RELATIONSHIP_UNAVAILABLE" : null,
        swapTransactionsWithTokenDeltas > 0 && swapTransactionsWithSignerOwnerMatch === 0
          ? "SIGNER_TOKEN_OWNER_RELATIONSHIP_UNAVAILABLE" : null,
        paginationTruncated ? "PAGINATION_TRUNCATED" : null,
        classifiedCount > 0 && classifiedCount < 3 ? "INSUFFICIENT_CONFIRMED_SWAPS" : null,
        skippedTransactions > 0 ? "UNCLASSIFIED_OR_NON_SWAP_TRANSACTIONS_PRESENT" : null
      ].filter((row): row is string => Boolean(row));
      // A numerical zero from a short or truncated sample is not evidence that
      // a market has zero participants. Preserve the raw observation for
      // validation, but expose participant counts to strategy consumers only
      // when the five-minute sample is trustworthy.
      const trustedForStrategy =
        (confidence === "HIGH" || confidence === "MEDIUM") &&
        coveragePercent5m >= 50 &&
        !paginationTruncated;
      if (!trustedForStrategy) missingReasons.push("PARTICIPANT_SAMPLE_NOT_TRUSTED");
      const value: ActualParticipantObservation = {
        uniqueParticipants5m: trustedForStrategy ? participants.size : null,
        uniqueBuyers5m: trustedForStrategy ? buyers.size : null,
        uniqueSellers5m: trustedForStrategy ? sellers.size : null,
        rawUniqueParticipants5m: participants.size,
        rawUniqueBuyers5m: buyers.size,
        rawUniqueSellers5m: sellers.size,
        largestBuyerShare: buyerStats.largestShare,
        largestSellerShare: sellerStats.largestShare,
        buyerConcentrationHhi: buyerStats.hhi,
        sellerConcentrationHhi: sellerStats.hhi,
        sampledTransactions: transactions.filter(Boolean).length,
        sampledAddress,
        sampledAddressType,
        addressTransactionCount: totalRows,
        oldestTransactionAt: oldestBlockTime ? new Date(oldestBlockTime * 1000).toISOString() : null,
        coveredSeconds5m: Math.min(300, coverageSeconds),
        coveragePercent5m,
        skippedTransactions,
        paginationTruncated,
        confidence,
        missingReasons,
        source: "helius_swap_confirmed_deltas",
        observedAt: new Date(now).toISOString()
      };
      cache.set(key, { expiresAt: now + SUCCESS_CACHE_MS, value });
      return value;
    } catch (error) {
      await runtimeSafetyService.providerError("onchain-participants", error).catch(() => undefined);
      const value = unavailable(now);
      cache.set(key, { expiresAt: now + FAILURE_COOLDOWN_MS, value });
      return value;
    }
  }
};
