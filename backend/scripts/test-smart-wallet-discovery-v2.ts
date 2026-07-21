import { smartWalletDiscoveryV2Service } from "../src/services/smartWalletDiscoveryV2Service.js";
import { env } from "../src/config/env.js";

const result = await smartWalletDiscoveryV2Service.discoverTradeFirstSmartWallets();

console.log(JSON.stringify({
  version: result.version,
  sourcePairsEvaluated: "sourcePairsEvaluated" in result ? result.sourcePairsEvaluated : 0,
  signaturesScanned: "signaturesScanned" in result ? result.signaturesScanned : 0,
  transactionFetches: "transactionFetches" in result ? result.transactionFetches : 0,
  solanaTrackerEnabled: "solanaTrackerEnabled" in result ? result.solanaTrackerEnabled : false,
  solanaTrackerRequestsUsed: "solanaTrackerRequestsUsed" in result ? result.solanaTrackerRequestsUsed : 0,
  solanaTrackerCandidatesFound: "solanaTrackerCandidatesFound" in result ? result.solanaTrackerCandidatesFound : 0,
  solanaTrackerRiskWarnings: "solanaTrackerRiskWarnings" in result ? result.solanaTrackerRiskWarnings : 0,
  candidatesDiscovered: "candidatesDiscovered" in result ? result.candidatesDiscovered : 0,
  candidatesEvaluated: "candidatesEvaluated" in result ? result.candidatesEvaluated : 0,
  activeWalletCount: result.rebalance?.activeWalletCount ?? 0,
  learningActiveWalletCount: result.rebalance?.learningActiveWalletCount ?? 0,
  qualifiedWallets: result.rebalance?.qualifiedWallets ?? 0,
  rejectedWallets: result.rebalance?.rejectedWallets ?? 0,
  skippedReason: "skippedReason" in result ? result.skippedReason : undefined
}, null, 2));

if ("sourcePairsEvaluated" in result && result.transactionFetches > env.walletDiscoveryV2MaxTransactionsPerRun) {
  throw new Error("V2 discovery exceeded the default bounded transaction fetch cap.");
}
