const observations = new Map<string, { priceUsd: number; observedAt: number }>();
const MIN_OBSERVATION_GAP_MS = 30_000;
const MAX_OBSERVATION_AGE_MS = 10 * 60_000;
const MIN_RECOVERY_PERCENT = 2;

export type DownturnRecovery = {
  confirmed: boolean;
  recoveryPercent: number | null;
  observationAgeSeconds: number | null;
};

export function observeDownturnRecovery(input: {
  tokenAddress: string;
  priceUsd: number | null;
  now?: number;
}): DownturnRecovery {
  const now = input.now ?? Date.now();
  if (!input.priceUsd || input.priceUsd <= 0) {
    return { confirmed: false, recoveryPercent: null, observationAgeSeconds: null };
  }

  const key = input.tokenAddress.toLowerCase();
  const previous = observations.get(key);
  observations.set(key, { priceUsd: input.priceUsd, observedAt: now });
  if (!previous) return { confirmed: false, recoveryPercent: null, observationAgeSeconds: null };

  const ageMs = now - previous.observedAt;
  const recoveryPercent = ((input.priceUsd - previous.priceUsd) / previous.priceUsd) * 100;
  return {
    confirmed:
      ageMs >= MIN_OBSERVATION_GAP_MS &&
      ageMs <= MAX_OBSERVATION_AGE_MS &&
      recoveryPercent >= MIN_RECOVERY_PERCENT,
    recoveryPercent,
    observationAgeSeconds: Math.max(0, Math.round(ageMs / 1000))
  };
}
