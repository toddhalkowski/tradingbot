import { smartWalletDiscoveryService } from "../src/services/smartWalletDiscoveryService.js";

const result = await smartWalletDiscoveryService.discoverCandidateWalletsFromDex();
console.log(JSON.stringify({
  version: "version" in result ? result.version : "legacy",
  sourcePairsEvaluated: "sourcePairsEvaluated" in result ? result.sourcePairsEvaluated : 0,
  signaturesScanned: "signaturesScanned" in result ? result.signaturesScanned : undefined,
  transactionFetches: "transactionFetches" in result ? result.transactionFetches : undefined,
  candidatesDiscovered: "candidatesDiscovered" in result ? result.candidatesDiscovered : 0,
  candidatesEvaluated: "candidatesEvaluated" in result ? result.candidatesEvaluated : 0,
  activeWalletCount: result.rebalance?.activeWalletCount ?? 0,
  currentActiveWalletTarget: result.rebalance?.currentActiveWalletTarget ?? 20,
  maxTrackedWallets: result.rebalance?.maxTrackedWallets ?? 50,
  skippedReason: "skippedReason" in result ? result.skippedReason : undefined
}, null, 2));
