import { prisma } from "../src/db/client.js";
import { walletCandidateService } from "../src/services/walletCandidateService.js";

try {
  const result = await walletCandidateService.evaluateStoredCandidates();
  console.log("Candidate evaluation result:", {
    evaluatedCandidates: result.evaluatedCandidates,
    qualifiedWallets: result.rebalance.qualifiedWallets,
    activeWalletCount: result.rebalance.activeWalletCount,
    learningActiveWalletCount: result.rebalance.learningActiveWalletCount,
    currentActiveWalletTarget: result.rebalance.currentActiveWalletTarget
  });
} finally {
  await prisma.$disconnect();
}
