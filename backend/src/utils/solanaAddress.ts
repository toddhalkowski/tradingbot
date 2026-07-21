const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]+$/;

export function isValidSolanaAddress(address: string) {
  const trimmed = address.trim();
  return trimmed.length >= 32 && trimmed.length <= 44 && BASE58_RE.test(trimmed);
}

export function normalizeSolanaAddress(address: string) {
  return address.trim();
}

export function shortSolanaAddress(address: string) {
  if (address.length <= 12) return address;
  return `${address.slice(0, 4)}...${address.slice(-4)}`;
}
