import { env } from "../../config/env.js";

let queue = Promise.resolve();
let nextRequestAt = 0;
let cooldownUntil = 0;
let consecutiveRateLimits = 0;

function delay(ms: number) {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

export async function waitForHeliusRequestSlot() {
  let release!: () => void;
  const previous = queue;
  queue = new Promise<void>((resolve) => { release = resolve; });
  await previous;
  try {
    const requestsPerSecond = Math.max(1, env.heliusRpcRequestsPerSecond);
    const minimumSpacingMs = Math.ceil(1_000 / requestsPerSecond);
    const waitUntil = Math.max(nextRequestAt, cooldownUntil);
    await delay(waitUntil - Date.now());
    nextRequestAt = Date.now() + minimumSpacingMs;
  } finally {
    release();
  }
}

export function recordHeliusSuccess() {
  consecutiveRateLimits = 0;
}

export function recordHeliusRateLimit(retryAfterHeader?: string | null) {
  consecutiveRateLimits += 1;
  const retryAfterSeconds = Number(retryAfterHeader ?? "");
  const retryAfterMs = Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0
    ? retryAfterSeconds * 1_000 : 0;
  const exponentialMs = Math.min(
    Math.max(env.helius429CooldownBaseMs, 1) * 2 ** Math.min(consecutiveRateLimits - 1, 10),
    Math.max(env.helius429CooldownMaxMs, env.helius429CooldownBaseMs)
  );
  cooldownUntil = Math.max(cooldownUntil, Date.now() + Math.max(retryAfterMs, exponentialMs));
  return { consecutiveRateLimits, cooldownUntil, cooldownMs: Math.max(retryAfterMs, exponentialMs) };
}

export function heliusGovernorStatus() {
  return {
    requestsPerSecond: Math.max(1, env.heliusRpcRequestsPerSecond),
    consecutiveRateLimits,
    cooldownUntil: cooldownUntil > Date.now() ? new Date(cooldownUntil).toISOString() : null
  };
}
