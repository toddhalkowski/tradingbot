import { env } from "../config/env.js";
import { dexScreenerClient } from "../integrations/dexScreener/dexScreenerClient.js";
import type { NormalizedDexPair } from "../integrations/dexScreener/dexScreenerTypes.js";
import { solanaReadClient } from "../integrations/solanaRead/solanaReadClient.js";
import type { SolanaReadTransaction } from "../integrations/solanaRead/solanaReadTypes.js";
import { mapTrackedWallet, trackedWalletRepository } from "../db/repositories/trackedWalletRepository.js";
import { walletCandidateRepository, mapWalletCandidate } from "../db/repositories/walletCandidateRepository.js";
import { walletTrackingService } from "./walletTrackingService.js";
import { walletCandidateService } from "./walletCandidateService.js";
import { walletRebalanceService } from "./walletRebalanceService.js";
import { smartWalletDiscoveryV2Service } from "./smartWalletDiscoveryV2Service.js";
import { isValidSolanaAddress, shortSolanaAddress } from "../utils/solanaAddress.js";
import { logger } from "../utils/logger.js";

const KNOWN_PROGRAM_ADDRESSES = new Set([
  "11111111111111111111111111111111",
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  "TokenzQdBNbLqP5VEhdkAS6EPFhke6xu6Fci6qg8A",
  "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL",
  "ComputeBudget111111111111111111111111111111"
]);

function passesMemeCoinMarketFilter(pair: NormalizedDexPair) {
  const marketCap = pair.marketCap ?? pair.fdv ?? 0;
  return pair.chainId === env.alertChainId &&
    pair.priceUsd !== null &&
    (pair.liquidityUsd ?? 0) >= env.minLiquidityUsd &&
    pair.volume1h >= env.minVolume1hUsd &&
    marketCap >= env.minMarketCapUsd &&
    marketCap <= env.maxMarketCapUsd;
}

function pubkeyFromAccountKey(accountKey: string | { pubkey?: string; signer?: boolean }) {
  if (typeof accountKey === "string") return { pubkey: accountKey, signer: false };
  return { pubkey: accountKey.pubkey, signer: Boolean(accountKey.signer) };
}

function extractCandidateWallets(transaction: SolanaReadTransaction, excludedAddresses: Set<string>) {
  const candidates = new Set<string>();
  const accountKeys = transaction.transaction?.message?.accountKeys ?? [];
  for (const accountKey of accountKeys) {
    const { pubkey, signer } = pubkeyFromAccountKey(accountKey);
    if (!pubkey || !signer) continue;
    if (!isValidSolanaAddress(pubkey) || KNOWN_PROGRAM_ADDRESSES.has(pubkey) || excludedAddresses.has(pubkey)) continue;
    candidates.add(pubkey);
  }

  for (const balance of [...(transaction.meta?.preTokenBalances ?? []), ...(transaction.meta?.postTokenBalances ?? [])]) {
    const owner = balance.owner;
    if (!owner) continue;
    if (!isValidSolanaAddress(owner) || KNOWN_PROGRAM_ADDRESSES.has(owner) || excludedAddresses.has(owner)) continue;
    candidates.add(owner);
  }

  return candidates;
}

export const smartWalletDiscoveryService = {
  async discoverCandidateWalletsFromDex() {
    if (env.enableSmartWalletDiscoveryV2) {
      return smartWalletDiscoveryV2Service.discoverTradeFirstSmartWallets();
    }
    if (!env.enableCandidateDiscovery) {
      return { discoveredCandidates: [], evaluatedCandidates: [], rebalance: null, skippedReason: "Candidate discovery is disabled." };
    }
    if (!solanaReadClient.isConfigured()) {
      return { discoveredCandidates: [], evaluatedCandidates: [], rebalance: null, skippedReason: "Solana read RPC is not configured." };
    }

    const events = await dexScreenerClient.discoverSolanaEvents();
    const pairs = (await dexScreenerClient.enrichTokenBatch(
      env.alertChainId,
      events.map((event) => event.tokenAddress)
    ))
      .filter(passesMemeCoinMarketFilter)
      .sort((a, b) => (b.volume1h + (b.liquidityUsd ?? 0)) - (a.volume1h + (a.liquidityUsd ?? 0)))
      .slice(0, env.walletDiscoveryTokenLimit);

    const candidateScores = new Map<string, { score: number; tokenHits: number; signatures: Set<string>; sourceTokenMint?: string; sourcePairAddress?: string }>();

    for (const pair of pairs) {
      const excluded = new Set([pair.tokenAddress, pair.pairAddress]);
      const signatures = await solanaReadClient.getSignaturesForAddress(pair.tokenAddress, {
        limit: env.walletDiscoverySignaturesPerToken
      }).catch((error) => {
        logger.warn("Candidate discovery token signature fetch failed", { token: pair.tokenAddress, error: error instanceof Error ? error.message : "Unknown error" });
        return [];
      });

      await Promise.all(signatures.map(async (signatureInfo) => {
        const transaction = await solanaReadClient.getTransaction(signatureInfo.signature).catch(() => null);
        if (!transaction) return;
        const wallets = extractCandidateWallets(transaction, excluded);
        for (const address of wallets) {
          const current = candidateScores.get(address) ?? { score: 0, tokenHits: 0, signatures: new Set<string>() };
          current.score += Math.min(25, Math.round((pair.volume1h / Math.max(env.minVolume1hUsd, 1)) * 5));
          current.score += Math.min(25, Math.round(((pair.liquidityUsd ?? 0) / Math.max(env.minLiquidityUsd, 1)) * 5));
          current.score += pair.boostAmount > 0 ? 5 : 0;
          current.tokenHits += 1;
          current.signatures.add(signatureInfo.signature);
          current.sourceTokenMint = current.sourceTokenMint ?? pair.tokenAddress;
          current.sourcePairAddress = current.sourcePairAddress ?? pair.pairAddress;
          candidateScores.set(address, current);
        }
      }));
    }

    const discoveredCandidates = [];
    const evaluatedCandidates = [];
    const rankedCandidates = Array.from(candidateScores.entries())
      .map(([address, stats]) => ({ address, ...stats, score: Math.min(100, stats.score + Math.min(20, stats.tokenHits * 2)) }))
      .sort((a, b) => b.score - a.score);

    for (const candidate of rankedCandidates) {
      const record = await walletCandidateRepository.create({
        address: candidate.address,
        source: "dexscreener_quicknode_discovery",
        sourceTokenMint: candidate.sourceTokenMint,
        sourcePairAddress: candidate.sourcePairAddress
      });
      await walletCandidateRepository.updateEvaluation(candidate.address, {
        preliminaryScore: candidate.score,
        evaluationStatus: "NEEDS_MORE_DATA",
        evaluatedSignatureCount: candidate.signatures.size,
        memeTradeCount: candidate.tokenHits,
        parserConfidenceAvg: null,
        rejectionReason: "needs parsed wallet activity before qualification"
      });
      discoveredCandidates.push(mapWalletCandidate({
        ...record,
        preliminaryScore: candidate.score,
        evaluationStatus: "NEEDS_MORE_DATA",
        evaluatedSignatureCount: candidate.signatures.size,
        memeTradeCount: candidate.tokenHits,
        parserConfidenceAvg: null,
        rejectionReason: "needs parsed wallet activity before qualification",
        lastEvaluatedAt: new Date()
      }));
    }

    for (const candidate of rankedCandidates.slice(0, env.maxCandidatesEvaluatedPerRun)) {
      const wallet = await walletTrackingService.addWallet({
        name: `Candidate ${shortSolanaAddress(candidate.address)}`,
        address: candidate.address,
        label: "candidate",
        notes: "Discovered from bounded DEX Screener plus Solana read-provider candidate evaluation.",
        backfill: false
      });
      const walletRecord = await trackedWalletRepository.find(wallet.id);
      if (!walletRecord) continue;

      const signatures = await solanaReadClient.getSignaturesForAddress(candidate.address, {
        limit: Math.min(env.candidateEvaluationSignatureLimit, env.maxCandidateBackfillSignatures)
      }).catch(() => []);
      for (const signatureInfo of signatures.reverse()) {
        await walletTrackingService.safeProcessSignature(walletRecord.id, signatureInfo.signature);
      }
      evaluatedCandidates.push({ address: candidate.address, signatureCount: signatures.length });
      logger.info("[WALLET_CANDIDATE_EVALUATED]", { wallet: candidate.address, signatureCount: signatures.length });
    }

    const rebalance = env.enableCandidateAutoPromotion ? await walletRebalanceService.rebalance() : null;
    for (const candidate of rankedCandidates.slice(0, env.maxCandidatesEvaluatedPerRun)) {
      const wallet = await trackedWalletRepository.find(candidate.address);
      if (!wallet) continue;
      await walletCandidateRepository.updateEvaluation(candidate.address, {
        preliminaryScore: wallet.walletScore,
        evaluationStatus: wallet.trackingStatus === "ACTIVE_TOP" || wallet.trackingStatus === "MANUAL_PINNED" ? "QUALIFIED" : wallet.trackingStatus === "NEEDS_MORE_DATA" || wallet.trackingStatus === "LEARNING_ACTIVE" || wallet.rankingLabel === "NEEDS_MORE_DATA" ? "NEEDS_MORE_DATA" : wallet.rejectionReason ? "REJECTED" : "EVALUATED",
        rejectionReason: wallet.trackingStatus === "NEEDS_MORE_DATA" || wallet.trackingStatus === "LEARNING_ACTIVE" || wallet.rankingLabel === "NEEDS_MORE_DATA" ? "needs more parsed meme coin activity before qualification" : wallet.rejectionReason,
        evaluatedSignatureCount: Math.min(env.candidateEvaluationSignatureLimit, env.maxCandidateBackfillSignatures),
        memeTradeCount: wallet.memeTradeCount,
        parserConfidenceAvg: wallet.parserConfidenceAvg
      });
    }
    return {
      sourcePairsEvaluated: pairs.length,
      candidatesDiscovered: discoveredCandidates.length,
      candidatesEvaluated: evaluatedCandidates.length,
      discoveredCandidates,
      evaluatedCandidates,
      rebalance
    };
  }
};
