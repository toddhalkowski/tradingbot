import { env } from "../src/config/env.js";

console.log("Wallet discovery limits:", {
  currentActiveWalletTarget: env.currentActiveWalletTarget,
  maxTrackedWallets: env.maxTrackedWallets,
  maxActiveWalletSubscriptions: env.maxActiveWalletSubscriptions,
  maxCandidatesEvaluatedPerRun: env.maxCandidatesEvaluatedPerRun,
  candidateEvaluationSignatureLimit: env.candidateEvaluationSignatureLimit,
  maxCandidateBackfillSignatures: env.maxCandidateBackfillSignatures
});

if (env.currentActiveWalletTarget !== 20) throw new Error("Current active wallet target must be 20.");
if (env.maxTrackedWallets > 50) throw new Error("Future max tracked wallet cap must be 50 or less.");
if (env.maxActiveWalletSubscriptions > 20) throw new Error("Active QuickNode subscriptions must be capped at 20.");
if (env.maxCandidatesEvaluatedPerRun < 5) throw new Error("Candidate evaluation limit is too low to build a useful learning wallet set.");
if (env.maxCandidatesEvaluatedPerRun > 20) throw new Error("Candidate evaluation limit is too high for controlled QuickNode usage.");
if (env.candidateEvaluationSignatureLimit > env.maxCandidateBackfillSignatures) throw new Error("Candidate signature limit exceeds backfill cap.");

console.log("Wallet discovery limit check passed.");
