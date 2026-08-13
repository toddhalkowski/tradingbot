import { env } from "../config/env.js";
import { walletCandidateRepository, mapWalletCandidate } from "../db/repositories/walletCandidateRepository.js";
import { solanaReadClient } from "../integrations/solanaRead/solanaReadClient.js";
import { isValidSolanaAddress, normalizeSolanaAddress } from "../utils/solanaAddress.js";

export const walletCandidateService = {
  async list() {
    const rows = await walletCandidateRepository.list();
    return rows.map(mapWalletCandidate);
  },

  async add(input: { address: string; source?: string; sourceTokenMint?: string | null; sourcePairAddress?: string | null }) {
    const address = normalizeSolanaAddress(input.address);
    if (!isValidSolanaAddress(address)) throw new Error("Invalid Solana wallet address.");
    const candidate = await walletCandidateRepository.create({
      address,
      source: input.source,
      sourceTokenMint: input.sourceTokenMint,
      sourcePairAddress: input.sourcePairAddress
    });
    return mapWalletCandidate(candidate);
  },

  async evaluate(addressInput: string) {
    const address = normalizeSolanaAddress(addressInput);
    if (!isValidSolanaAddress(address)) throw new Error("Invalid Solana wallet address.");
    if (!solanaReadClient.isConfigured()) throw new Error("Solana read RPC is not configured.");

    const limit = Math.min(env.candidateEvaluationSignatureLimit, env.maxCandidateBackfillSignatures);
    const signatures = await solanaReadClient.getSignaturesForAddress(address, { limit, priority: "QUALIFIED_WALLET" });
    const preliminaryScore = Math.min(100, Math.round((signatures.length / Math.max(limit, 1)) * 50));
    await walletCandidateRepository.updateEvaluation(address, {
      preliminaryScore,
      evaluationStatus: "NEEDS_MORE_DATA",
      evaluatedSignatureCount: signatures.length,
      memeTradeCount: 0,
      rejectionReason: "needs more parsed meme coin activity before qualification"
    });
    return { address, preliminaryScore, evaluatedSignatureCount: signatures.length, evaluationStatus: "NEEDS_MORE_DATA" };
  },

  async evaluateStoredCandidates() {
    if (!solanaReadClient.isConfigured()) throw new Error("Solana read RPC is not configured.");
    const candidates = await walletCandidateRepository.listForEvaluation(env.maxCandidatesEvaluatedPerRun);
    const { walletTrackingService } = await import("./walletTrackingService.js");
    const { walletRebalanceService } = await import("./walletRebalanceService.js");
    const { trackedWalletRepository } = await import("../db/repositories/trackedWalletRepository.js");
    const evaluated = [];

    for (const candidate of candidates) {
      const wallet = await walletTrackingService.addWallet({
        name: `Candidate ${candidate.address.slice(0, 4)}...${candidate.address.slice(-4)}`,
        address: candidate.address,
        label: "candidate",
        notes: "Candidate wallet awaiting top-20 quality qualification.",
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

      evaluated.push({ address: candidate.address, signatureCount: signatures.length });
    }

    const rebalance = await walletRebalanceService.rebalance();
    for (const item of evaluated) {
      const wallet = await trackedWalletRepository.find(item.address);
      await walletCandidateRepository.updateEvaluation(item.address, {
        preliminaryScore: wallet?.walletScore ?? 0,
        evaluationStatus: wallet?.trackingStatus === "ACTIVE_TOP" || wallet?.trackingStatus === "MANUAL_PINNED" ? "QUALIFIED" : wallet?.trackingStatus === "NEEDS_MORE_DATA" || wallet?.trackingStatus === "LEARNING_ACTIVE" || wallet?.rankingLabel === "NEEDS_MORE_DATA" ? "NEEDS_MORE_DATA" : wallet?.rejectionReason ? "REJECTED" : "EVALUATED",
        rejectionReason: wallet?.trackingStatus === "NEEDS_MORE_DATA" || wallet?.trackingStatus === "LEARNING_ACTIVE" || wallet?.rankingLabel === "NEEDS_MORE_DATA" ? "needs more parsed meme coin activity before qualification" : wallet?.rejectionReason ?? null,
        evaluatedSignatureCount: item.signatureCount,
        memeTradeCount: wallet?.memeTradeCount ?? 0,
        parserConfidenceAvg: wallet?.parserConfidenceAvg ?? null
      });
    }

    return { evaluatedCandidates: evaluated.length, evaluated, rebalance };
  }
};
