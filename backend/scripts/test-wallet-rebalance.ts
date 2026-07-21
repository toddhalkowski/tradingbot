import { walletRebalanceService } from "../src/services/walletRebalanceService.js";

const result = await walletRebalanceService.rebalance();
console.log("Wallet rebalance result:", {
  evaluatedWallets: result.evaluatedWallets,
  promotedWallets: result.promotedWallets,
  demotedWallets: result.demotedWallets,
  activeWalletCount: result.activeWalletCount,
  maxTrackedWallets: result.maxTrackedWallets
});
