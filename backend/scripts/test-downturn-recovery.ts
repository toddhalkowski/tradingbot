import { observeDownturnRecovery } from "../src/services/buyStrategy/downturnRecoveryService.js";

const tokenAddress = "RecoveryToken111111111111111111111111111";
const first = observeDownturnRecovery({ tokenAddress, priceUsd: 1, now: 1_000_000 });
if (first.confirmed) throw new Error("First observation cannot confirm recovery.");

const tooSoon = observeDownturnRecovery({ tokenAddress, priceUsd: 1.03, now: 1_010_000 });
if (tooSoon.confirmed) throw new Error("Recovery cannot confirm before the minimum observation gap.");

const confirmed = observeDownturnRecovery({ tokenAddress, priceUsd: 1.06, now: 1_050_000 });
if (!confirmed.confirmed) throw new Error("Expected a 2%+ recovery across spaced observations to confirm.");

console.log("Downturn recovery checks OK.");
