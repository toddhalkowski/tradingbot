import { env } from "../src/config/env.js";

console.log("Wallet subscription caps configured:", {
  currentActiveWalletTarget: env.currentActiveWalletTarget,
  maxActiveWalletSubscriptions: env.maxActiveWalletSubscriptions,
  maxTrackedWallets: env.maxTrackedWallets
});
if (env.currentActiveWalletTarget > 20) {
  throw new Error("CURRENT_ACTIVE_WALLET_TARGET should not exceed 20 until you explicitly raise it.");
}
if (env.maxActiveWalletSubscriptions > 20) {
  throw new Error("MAX_ACTIVE_WALLET_SUBSCRIPTIONS should not exceed 20 right now.");
}
if (env.maxTrackedWallets > 50) {
  throw new Error("MAX_TRACKED_WALLETS should not exceed the future cap of 50.");
}
console.log("Subscription cap check passed.");
