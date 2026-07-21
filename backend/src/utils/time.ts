export function nowMs() {
  return Date.now();
}

export function elapsedMs(startedAt: number) {
  return Date.now() - startedAt;
}

export function minutesAgo(minutes: number) {
  return new Date(Date.now() - minutes * 60_000);
}

export function pairAgeMinutes(pairCreatedAt?: Date | null) {
  if (!pairCreatedAt) return null;
  return Math.max(0, Math.floor((Date.now() - pairCreatedAt.getTime()) / 60_000));
}
