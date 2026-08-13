import { env } from "../config/env.js";
import { trackedWalletRepository } from "../db/repositories/trackedWalletRepository.js";
import { mapWalletCandidate, walletCandidateRepository } from "../db/repositories/walletCandidateRepository.js";
import { dexScreenerClient } from "../integrations/dexScreener/dexScreenerClient.js";
import type { NormalizedDexPair } from "../integrations/dexScreener/dexScreenerTypes.js";
import { solanaReadClient } from "../integrations/solanaRead/solanaReadClient.js";
import type { SolanaReadTokenBalance, SolanaReadTransaction } from "../integrations/solanaRead/solanaReadTypes.js";
import { solanaTrackerClient } from "../integrations/solanaTracker/solanaTrackerClient.js";
import type { SolanaTrackerWalletCandidate } from "../integrations/solanaTracker/solanaTrackerTypes.js";
import { isValidSolanaAddress, shortSolanaAddress } from "../utils/solanaAddress.js";
import { logger } from "../utils/logger.js";
import { walletTrackingService } from "./walletTrackingService.js";
import { walletRebalanceService } from "./walletRebalanceService.js";
import { prisma } from "../db/client.js";

const KNOWN_NON_TRADER_ADDRESSES = new Set([
  "11111111111111111111111111111111",
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  "TokenzQdBNbLqP5VEhdkAS6EPFhke6xu6Fci6qg8A",
  "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL",
  "ComputeBudget111111111111111111111111111111"
]);

type CandidateStats = {
  address: string;
  score: number;
  tokenHits: number;
  sourceTokenMint: string;
  sourcePairAddress: string;
  signatures: Set<string>;
  distinctTokens: Set<string>;
  earliestEntryMinutes: number | null;
  solSpentHits: number;
  signerHits: number;
  buyLikeHits: number;
  solanaTrackerHits: number;
  solanaTrackerScoreHint: number;
};

function amount(balance: SolanaReadTokenBalance) {
  const parsed = balance.uiTokenAmount?.uiAmount;
  if (parsed !== null && parsed !== undefined) return parsed;
  const raw = Number(balance.uiTokenAmount?.amount ?? 0);
  const decimals = balance.uiTokenAmount?.decimals ?? 0;
  return raw / 10 ** decimals;
}

function keyToString(key: string | { pubkey?: string }) {
  return typeof key === "string" ? key : key.pubkey ?? "";
}

function signerSet(transaction: SolanaReadTransaction) {
  const signers = new Set<string>();
  for (const key of transaction.transaction?.message?.accountKeys ?? []) {
    if (typeof key === "object" && key.signer && key.pubkey) signers.add(key.pubkey);
  }
  return signers;
}

function solChangeForOwner(transaction: SolanaReadTransaction, owner: string) {
  const accountKeys = transaction.transaction?.message?.accountKeys ?? [];
  const index = accountKeys.findIndex((key) => keyToString(key) === owner);
  if (index < 0) return 0;
  const pre = transaction.meta?.preBalances?.[index] ?? 0;
  const post = transaction.meta?.postBalances?.[index] ?? 0;
  return (post - pre) / 1_000_000_000;
}

function balanceMap(balances: SolanaReadTokenBalance[] = [], tokenMint: string) {
  const byOwner = new Map<string, number>();
  for (const balance of balances) {
    if (balance.mint !== tokenMint || !balance.owner) continue;
    byOwner.set(balance.owner, (byOwner.get(balance.owner) ?? 0) + amount(balance));
  }
  return byOwner;
}

function pairAgeMinutes(pair: NormalizedDexPair) {
  if (!pair.pairCreatedAt) return null;
  return Math.max(0, Math.floor((Date.now() - pair.pairCreatedAt.getTime()) / 60_000));
}

function walletDiscoveryPairPriority(pair: NormalizedDexPair) {
  const age = pairAgeMinutes(pair) ?? Number.POSITIVE_INFINITY;
  const recentlyLaunched = age <= 6 * 60 ? 1 : 0;
  return recentlyLaunched * 1_000 + scorePair(pair);
}

function transactionEntryMinutes(pair: NormalizedDexPair, transaction: SolanaReadTransaction) {
  if (!pair.pairCreatedAt || !transaction.blockTime) return null;
  return Math.max(0, Math.floor(((transaction.blockTime * 1000) - pair.pairCreatedAt.getTime()) / 60_000));
}

function passesV2PairFilter(pair: NormalizedDexPair) {
  const marketCap = pair.marketCap ?? pair.fdv ?? 0;
  const txns5m = pair.buys5m + pair.sells5m;
  return pair.chainId === env.alertChainId &&
    pair.priceUsd !== null &&
    (pair.liquidityUsd ?? 0) >= env.minLiquidityUsd &&
    pair.volume5m >= env.minVolume5mUsd &&
    pair.volume1h >= env.minVolume1hUsd &&
    marketCap >= env.minMarketCapUsd &&
    marketCap <= env.maxMarketCapUsd &&
    txns5m >= env.min5mTxns;
}

function scorePair(pair: NormalizedDexPair) {
  const liquidityScore = Math.min(20, Math.round(((pair.liquidityUsd ?? 0) / Math.max(env.minLiquidityUsd, 1)) * 6));
  const volumeScore = Math.min(20, Math.round((pair.volume5m / Math.max(env.minVolume5mUsd, 1)) * 8 + (pair.volume1h / Math.max(env.minVolume1hUsd, 1)) * 4));
  const txnScore = Math.min(15, pair.buys5m + pair.sells5m);
  const buyPressure = pair.sells5m > 0 ? pair.buys5m / pair.sells5m : pair.buys5m;
  const buyPressureScore = Math.min(12, Math.round(buyPressure * 4));
  const age = pairAgeMinutes(pair);
  const earlyScore = age === null ? 3 : age <= 60 ? 15 : age <= 240 ? 10 : age <= 1440 ? 5 : 0;
  const metadataScore = (pair.websiteUrl ? 2 : 0) + (pair.twitterUrl ? 2 : 0) + (pair.telegramUrl ? 2 : 0) + (pair.boostAmount > 0 ? 3 : 0);
  return liquidityScore + volumeScore + txnScore + buyPressureScore + earlyScore + metadataScore;
}

function extractProbableBuyers(pair: NormalizedDexPair, transaction: SolanaReadTransaction) {
  const buyers: Array<{ address: string; tokenDelta: number; solChange: number; isSigner: boolean; entryMinutes: number | null }> = [];
  if (transaction.meta?.err) return buyers;

  const excluded = new Set([pair.tokenAddress, pair.pairAddress, ...KNOWN_NON_TRADER_ADDRESSES]);
  const pre = balanceMap(transaction.meta?.preTokenBalances ?? [], pair.tokenAddress);
  const post = balanceMap(transaction.meta?.postTokenBalances ?? [], pair.tokenAddress);
  const signers = signerSet(transaction);

  for (const [owner, postAmount] of post.entries()) {
    const tokenDelta = postAmount - (pre.get(owner) ?? 0);
    if (tokenDelta <= 0) continue;
    if (!isValidSolanaAddress(owner) || excluded.has(owner)) continue;
    const solChange = solChangeForOwner(transaction, owner);
    const isSigner = signers.has(owner);
    if (!isSigner && solChange >= 0) continue;
    buyers.push({
      address: owner,
      tokenDelta,
      solChange,
      isSigner,
      entryMinutes: transactionEntryMinutes(pair, transaction)
    });
  }

  return buyers;
}

function addBuyerScore(
  candidates: Map<string, CandidateStats>,
  pair: NormalizedDexPair,
  signature: string,
  buyer: { address: string; solChange: number; isSigner: boolean; entryMinutes: number | null }
) {
  const current = candidates.get(buyer.address) ?? {
    address: buyer.address,
    score: 0,
    tokenHits: 0,
    sourceTokenMint: pair.tokenAddress,
    sourcePairAddress: pair.pairAddress,
    signatures: new Set<string>(),
    distinctTokens: new Set<string>(),
    earliestEntryMinutes: null,
    solSpentHits: 0,
    signerHits: 0,
    buyLikeHits: 0,
    solanaTrackerHits: 0,
    solanaTrackerScoreHint: 0
  };

  const earlyEntryScore = buyer.entryMinutes === null ? 4 : buyer.entryMinutes <= 30 ? 22 : buyer.entryMinutes <= 120 ? 16 : buyer.entryMinutes <= 360 ? 9 : 3;
  const solSpentScore = buyer.solChange < -0.000001 ? 12 : 0;
  const signerScore = buyer.isSigner ? 8 : 0;
  const pairScore = Math.min(35, scorePair(pair));

  current.score += earlyEntryScore + solSpentScore + signerScore + pairScore;
  current.tokenHits += 1;
  current.buyLikeHits += 1;
  if (buyer.solChange < -0.000001) current.solSpentHits += 1;
  if (buyer.isSigner) current.signerHits += 1;
  current.signatures.add(signature);
  current.distinctTokens.add(pair.tokenAddress);
  current.sourceTokenMint = current.sourceTokenMint ?? pair.tokenAddress;
  current.sourcePairAddress = current.sourcePairAddress ?? pair.pairAddress;
  current.earliestEntryMinutes = current.earliestEntryMinutes === null
    ? buyer.entryMinutes
    : buyer.entryMinutes === null
      ? current.earliestEntryMinutes
      : Math.min(current.earliestEntryMinutes, buyer.entryMinutes);
  candidates.set(buyer.address, current);
}

function addSolanaTrackerCandidate(
  candidates: Map<string, CandidateStats>,
  pair: NormalizedDexPair,
  candidate: SolanaTrackerWalletCandidate
) {
  const current = candidates.get(candidate.wallet) ?? {
    address: candidate.wallet,
    score: 0,
    tokenHits: 0,
    sourceTokenMint: pair.tokenAddress,
    sourcePairAddress: pair.pairAddress,
    signatures: new Set<string>(),
    distinctTokens: new Set<string>(),
    earliestEntryMinutes: null,
    solSpentHits: 0,
    signerHits: 0,
    buyLikeHits: 0,
    solanaTrackerHits: 0,
    solanaTrackerScoreHint: 0
  };

  current.score += Math.min(45, candidate.scoreHint) + Math.min(25, scorePair(pair));
  current.tokenHits += 1;
  current.solanaTrackerHits += 1;
  current.solanaTrackerScoreHint = Math.max(current.solanaTrackerScoreHint, candidate.scoreHint);
  current.distinctTokens.add(pair.tokenAddress);
  current.sourceTokenMint = current.sourceTokenMint ?? pair.tokenAddress;
  current.sourcePairAddress = current.sourcePairAddress ?? pair.pairAddress;
  candidates.set(candidate.wallet, current);
}

export const smartWalletDiscoveryV2Service = {
  async discoverTradeFirstSmartWallets() {
    if (!env.enableCandidateDiscovery) {
      return { version: "v2", discoveredCandidates: [], evaluatedCandidates: [], rebalance: null, skippedReason: "Candidate discovery is disabled." };
    }
    if (!env.enableSmartWalletDiscoveryV2) {
      return { version: "v2", discoveredCandidates: [], evaluatedCandidates: [], rebalance: null, skippedReason: "Smart wallet discovery v2 is disabled." };
    }
    if (!solanaReadClient.isConfigured()) {
      return { version: "v2", discoveredCandidates: [], evaluatedCandidates: [], rebalance: null, skippedReason: "Solana read RPC is not configured." };
    }

    const [dexEvents, successfulLaunches] = await Promise.all([
      dexScreenerClient.discoverSolanaEvents(),
      prisma.$queryRaw<Array<{tokenAddress:string}>>`
        SELECT DISTINCT o.token_address AS "tokenAddress" FROM trade_outcomes o
        JOIN paper_positions p ON p.id=o.paper_position_id
        WHERE p.entry_ts >= now()-interval '48 hours'
          AND (o.final_return_percent > 0 OR o.max_gain_percent >= 25)
        ORDER BY o.token_address LIMIT 20
      `.catch(()=>[])
    ]);
    const events = [
      ...successfulLaunches.map((row)=>({chainId:env.alertChainId,tokenAddress:row.tokenAddress,source:"recent_successful_launch",sources:["recent_successful_launch"],receivedAt:Date.now()})),
      ...dexEvents
    ].filter((event,index,rows)=>rows.findIndex((row)=>row.tokenAddress.toLowerCase()===event.tokenAddress.toLowerCase())===index);
    const pairs = (await dexScreenerClient.enrichTokenBatch(
      env.alertChainId,
      events.map((event) => event.tokenAddress)
    ))
      .filter(passesV2PairFilter)
      .filter((pair) => (pairAgeMinutes(pair) ?? Number.POSITIVE_INFINITY) <= 24 * 60)
      .sort((a, b) => walletDiscoveryPairPriority(b) - walletDiscoveryPairPriority(a))
      .slice(0, env.walletDiscoveryV2MaxPairs);

    const candidates = new Map<string, CandidateStats>();
    let transactionFetches = 0;
    let signaturesScanned = 0;
    let solanaTrackerRequestsUsed = 0;
    let solanaTrackerCandidatesFound = 0;
    let solanaTrackerRiskWarnings = 0;

    for (const pair of pairs) {
      if (transactionFetches >= env.walletDiscoveryV2MaxTransactionsPerRun) break;
      if (solanaTrackerClient.isEnabled() && solanaTrackerRequestsUsed + 4 <= env.solanaTrackerMaxRequestsPerRun) {
        const [riskResult, walletResult] = await Promise.allSettled([
          solanaTrackerClient.getTokenRisk(pair.tokenAddress),
          solanaTrackerClient.getWalletCandidatesForToken(pair.tokenAddress, env.solanaTrackerWalletsPerToken)
        ]);
        solanaTrackerRequestsUsed += 4;

        if (riskResult.status === "fulfilled" && (riskResult.value.rugged || riskResult.value.risks.some((risk) => risk.toLowerCase().includes("rug")))) {
          solanaTrackerRiskWarnings += 1;
          logger.warn("[SOLANA_TRACKER_TOKEN_RISK_WARNING]", {
            token: pair.tokenSymbol,
            tokenAddress: pair.tokenAddress,
            riskScore: riskResult.value.riskScore,
            riskCount: riskResult.value.risks.length
          });
        }

        if (walletResult.status === "fulfilled") {
          solanaTrackerCandidatesFound += walletResult.value.length;
          for (const candidate of walletResult.value) {
            addSolanaTrackerCandidate(candidates, pair, candidate);
          }
        } else {
          logger.warn("[SOLANA_TRACKER_WALLET_CANDIDATES_FAILED]", {
            token: pair.tokenSymbol,
            tokenAddress: pair.tokenAddress,
            error: walletResult.reason instanceof Error ? walletResult.reason.message : "Unknown SolanaTracker error"
          });
        }
      }

      const signatures = await solanaReadClient.getSignaturesForAddress(pair.tokenAddress, {
        limit: env.walletDiscoveryV2SignaturesPerPair
      }).catch((error) => {
        logger.warn("[SMART_WALLET_V2_SIGNATURE_FETCH_FAILED]", { token: pair.tokenAddress, error: error instanceof Error ? error.message : "Unknown error" });
        return [];
      });

      signaturesScanned += signatures.length;
      for (const signatureInfo of signatures) {
        if (transactionFetches >= env.walletDiscoveryV2MaxTransactionsPerRun) break;
        const transaction = await solanaReadClient.getTransaction(signatureInfo.signature).catch((error) => {
          logger.warn("[SMART_WALLET_V2_TRANSACTION_FETCH_FAILED]", { signature: signatureInfo.signature, error: error instanceof Error ? error.message : "Unknown error" });
          return null;
        });
        transactionFetches += 1;
        if (!transaction) continue;

        const buyers = extractProbableBuyers(pair, transaction);
        for (const buyer of buyers) {
          addBuyerScore(candidates, pair, signatureInfo.signature, buyer);
        }
      }
    }

    const rankedCandidates = Array.from(candidates.values())
      .map((candidate) => ({
        ...candidate,
        score: Math.min(100, Math.round(
          candidate.score +
          Math.min(15, candidate.distinctTokens.size * 5) +
          Math.min(10, candidate.buyLikeHits * 2) +
          Math.min(10, candidate.solSpentHits * 3)
        ))
      }))
      .filter((candidate) => candidate.score >= env.walletDiscoveryV2MinCandidateScore)
      .sort((a, b) => b.score - a.score);

    const discoveredCandidates = [];
    const evaluatedCandidates = [];

    for (const candidate of rankedCandidates) {
      const sourceLabel = candidate.solanaTrackerHits > 0 ? "solanatracker_trade_first_v2" : "dexscreener_trade_first_v2";
      const record = await walletCandidateRepository.create({
        address: candidate.address,
        source: sourceLabel,
        sourceTokenMint: candidate.sourceTokenMint,
        sourcePairAddress: candidate.sourcePairAddress
      });
      await walletCandidateRepository.updateEvaluation(candidate.address, {
        preliminaryScore: candidate.score,
        evaluationStatus: "NEEDS_MORE_DATA",
        evaluatedSignatureCount: candidate.signatures.size,
        memeTradeCount: candidate.tokenHits,
        parserConfidenceAvg: null,
        rejectionReason: `${sourceLabel}; needs ${env.minTotalMemeTrades} parsed meme trades to qualify`
      });
      discoveredCandidates.push(mapWalletCandidate({
        ...record,
        preliminaryScore: candidate.score,
        evaluationStatus: "NEEDS_MORE_DATA",
        evaluationError: null,
        rejectionReason: `${sourceLabel}; needs ${env.minTotalMemeTrades} parsed meme trades to qualify`,
        evaluatedSignatureCount: candidate.signatures.size,
        memeTradeCount: candidate.tokenHits,
        parserConfidenceAvg: null,
        lastEvaluatedAt: new Date()
      }));
    }

    for (const candidate of rankedCandidates.slice(0, env.maxCandidatesEvaluatedPerRun)) {
      const wallet = await walletTrackingService.addWallet({
        name: `${candidate.solanaTrackerHits > 0 ? "SolanaTracker" : "Trade-first"} ${shortSolanaAddress(candidate.address)}`,
        address: candidate.address,
        label: candidate.solanaTrackerHits > 0 ? "solanatracker-candidate" : "trade-first-candidate",
        notes: `Discovered from smart wallet v2. Early buyer hits: ${candidate.buyLikeHits}. SolanaTracker hits: ${candidate.solanaTrackerHits}.`,
        backfill: false
      });
      const walletRecord = await trackedWalletRepository.find(wallet.id);
      if (!walletRecord) continue;

      const sourceSignatures = candidate.signatures.size > 0
        ? Array.from(candidate.signatures).slice(0, Math.min(10, env.candidateEvaluationSignatureLimit))
        : (await solanaReadClient.getSignaturesForAddress(candidate.address, { limit: Math.min(10, env.candidateEvaluationSignatureLimit) }).catch(() => []))
          .map((signature) => signature.signature);

      for (const signature of sourceSignatures.reverse()) {
        await walletTrackingService.safeProcessSignature(walletRecord.id, signature);
      }
      evaluatedCandidates.push({
        address: candidate.address,
        score: candidate.score,
        sourceSignaturesProcessed: sourceSignatures.length,
        buyLikeHits: candidate.buyLikeHits,
        solanaTrackerHits: candidate.solanaTrackerHits,
        earliestEntryMinutes: candidate.earliestEntryMinutes
      });
      logger.info("[SMART_WALLET_V2_CANDIDATE_EVALUATED]", {
        wallet: candidate.address,
        score: candidate.score,
        buyLikeHits: candidate.buyLikeHits,
        solanaTrackerHits: candidate.solanaTrackerHits,
        sourceSignatures: candidate.signatures.size
      });
    }

    const rebalance = env.enableCandidateAutoPromotion ? await walletRebalanceService.rebalance() : null;

    for (const candidate of rankedCandidates.slice(0, env.maxCandidatesEvaluatedPerRun)) {
      const wallet = await trackedWalletRepository.find(candidate.address);
      if (!wallet) continue;
      await walletCandidateRepository.updateEvaluation(candidate.address, {
        preliminaryScore: Math.max(candidate.score, wallet.walletScore),
        evaluationStatus: ["QUALIFIED_ACTIVE", "QUALIFIED_SHADOW", "MANUAL_PINNED"].includes(wallet.trackingStatus) ? "QUALIFIED" : ["NEEDS_MORE_DATA", "LEARNING_POLL"].includes(wallet.trackingStatus) || wallet.rankingLabel === "NEEDS_MORE_DATA" ? "NEEDS_MORE_DATA" : wallet.rejectionReason ? "REJECTED" : "EVALUATED",
        rejectionReason: ["NEEDS_MORE_DATA", "LEARNING_POLL"].includes(wallet.trackingStatus) || wallet.rankingLabel === "NEEDS_MORE_DATA" ? "trade-first buyer candidate; needs more parsed meme coin activity before qualification" : wallet.rejectionReason,
        evaluatedSignatureCount: candidate.signatures.size,
        memeTradeCount: wallet.memeTradeCount,
        parserConfidenceAvg: wallet.parserConfidenceAvg
      });
    }

    return {
      version: "v2",
      sourcePairsEvaluated: pairs.length,
      signaturesScanned,
      transactionFetches,
      solanaTrackerEnabled: solanaTrackerClient.isEnabled(),
      solanaTrackerRequestsUsed,
      solanaTrackerCandidatesFound,
      solanaTrackerRiskWarnings,
      candidatesDiscovered: discoveredCandidates.length,
      candidatesEvaluated: evaluatedCandidates.length,
      discoveredCandidates,
      evaluatedCandidates,
      rebalance
    };
  }
};
