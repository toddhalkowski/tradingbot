type DedupeRecord = {
  expiresAt: number;
};

const seen = new Map<string, DedupeRecord>();

export const walletEventDedupe = {
  has(signature: string) {
    const record = seen.get(signature);
    if (!record) return false;
    if (record.expiresAt < Date.now()) {
      seen.delete(signature);
      return false;
    }
    return true;
  },

  add(signature: string, ttlMs: number) {
    seen.set(signature, { expiresAt: Date.now() + ttlMs });
  },

  prune() {
    const now = Date.now();
    for (const [signature, record] of seen.entries()) {
      if (record.expiresAt < now) seen.delete(signature);
    }
  }
};
