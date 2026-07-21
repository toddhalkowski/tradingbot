import { env } from "../src/config/env.js";

console.log("Candidate evaluation limits:", {
  candidateEvaluationSignatureLimit: env.candidateEvaluationSignatureLimit,
  maxCandidatesEvaluatedPerRun: env.maxCandidatesEvaluatedPerRun,
  maxCandidateBackfillSignatures: env.maxCandidateBackfillSignatures
});

if (env.candidateEvaluationSignatureLimit > env.maxCandidateBackfillSignatures) {
  throw new Error("Candidate signature limit exceeds max candidate backfill limit.");
}

console.log("Candidate evaluation limit check passed.");
