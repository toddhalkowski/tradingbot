const buckets = new Map<string, number>();

export function isWithinCooldown(key: string, cooldownMs: number) {
  const lastSeen = buckets.get(key);
  return Boolean(lastSeen && Date.now() - lastSeen < cooldownMs);
}

export function markCooldown(key: string) {
  buckets.set(key, Date.now());
}

export function clearExpiredCooldowns(maxAgeMs: number) {
  const now = Date.now();
  for (const [key, timestamp] of buckets.entries()) {
    if (now - timestamp > maxAgeMs) buckets.delete(key);
  }
}
