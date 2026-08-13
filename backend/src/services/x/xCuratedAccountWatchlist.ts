export type XCuratedWatchlistRole = "EXACT_MINT_CANDIDATE" | "NARRATIVE_CONFIRMATION" | "DISCOVERED_CHALLENGER";

export type XCuratedAccount = {
  username: string;
  role: XCuratedWatchlistRole;
};

export const X_CURATED_ACCOUNTS: XCuratedAccount[] = [
  { username: "exitliquid1ty", role: "EXACT_MINT_CANDIDATE" },
  { username: "MageArez", role: "EXACT_MINT_CANDIDATE" },
  { username: "rekzed1", role: "EXACT_MINT_CANDIDATE" },
  { username: "degenmaya", role: "EXACT_MINT_CANDIDATE" },
  { username: "VeigarCrypto", role: "EXACT_MINT_CANDIDATE" },
  { username: "NeoCallss", role: "EXACT_MINT_CANDIDATE" },
  { username: "guidustyy", role: "EXACT_MINT_CANDIDATE" },
  { username: "LexaproTrader", role: "EXACT_MINT_CANDIDATE" },
  { username: "yodacalls", role: "EXACT_MINT_CANDIDATE" },
  { username: "slingoorio", role: "EXACT_MINT_CANDIDATE" },
  { username: "blknoiz06", role: "NARRATIVE_CONFIRMATION" },
  { username: "kookster", role: "NARRATIVE_CONFIRMATION" },
  { username: "frankdegods", role: "NARRATIVE_CONFIRMATION" },
  { username: "murad", role: "NARRATIVE_CONFIRMATION" },
  { username: "theonomix", role: "NARRATIVE_CONFIRMATION" },
  { username: "notdecu", role: "NARRATIVE_CONFIRMATION" },
  { username: "Cented7", role: "NARRATIVE_CONFIRMATION" },
  { username: "Cupseyy", role: "NARRATIVE_CONFIRMATION" },
  { username: "FlippingProfits", role: "NARRATIVE_CONFIRMATION" },
  { username: "NachSOL", role: "NARRATIVE_CONFIRMATION" },
  { username: "vibed333", role: "DISCOVERED_CHALLENGER" },
  { username: "Lowskii_gg", role: "DISCOVERED_CHALLENGER" },
  { username: "jijo_exe", role: "DISCOVERED_CHALLENGER" },
  { username: "tilcrypto", role: "DISCOVERED_CHALLENGER" },
  { username: "bandeez", role: "DISCOVERED_CHALLENGER" },
  { username: "technoviking46", role: "DISCOVERED_CHALLENGER" },
  { username: "moneymaykah_", role: "DISCOVERED_CHALLENGER" },
  { username: "assasin_eth", role: "DISCOVERED_CHALLENGER" },
  { username: "OrangeSBS", role: "DISCOVERED_CHALLENGER" },
  { username: "ratwizardx", role: "DISCOVERED_CHALLENGER" },
  { username: "ShockedJS", role: "DISCOVERED_CHALLENGER" },
  { username: "CookerFlips", role: "DISCOVERED_CHALLENGER" },
  { username: "RowdyCrypto", role: "DISCOVERED_CHALLENGER" },
  { username: "Kevsznx", role: "DISCOVERED_CHALLENGER" },
  { username: "ohbrox", role: "DISCOVERED_CHALLENGER" },
  { username: "404flipped", role: "DISCOVERED_CHALLENGER" },
  { username: "Quanterty", role: "DISCOVERED_CHALLENGER" },
  { username: "waddles_eth", role: "DISCOVERED_CHALLENGER" },
  { username: "Euris_JT", role: "DISCOVERED_CHALLENGER" },
  { username: "kreo444", role: "DISCOVERED_CHALLENGER" }
];

export function curatedAccountByUsername(username: string) {
  const normalized = username.replace(/^@/, "").toLowerCase();
  return X_CURATED_ACCOUNTS.find((account) => account.username.toLowerCase() === normalized) ?? null;
}

export function rotatingCuratedAccounts(role: XCuratedWatchlistRole, limit: number, scanIndex: number, rotationStep = limit) {
  const accounts = X_CURATED_ACCOUNTS.filter((account) => account.role === role);
  if (!accounts.length || limit <= 0) return [];
  const start = (Math.max(0, scanIndex) * Math.max(1, rotationStep)) % accounts.length;
  return Array.from({ length: Math.min(limit, accounts.length) }, (_, offset) => accounts[(start + offset) % accounts.length]);
}
