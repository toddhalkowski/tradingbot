import "../src/config/env.js";
import { quickNodeClient } from "../src/integrations/quicknode/quickNodeClient.js";
import { isValidSolanaAddress } from "../src/utils/solanaAddress.js";

const address = process.argv[2];
if (!address || !isValidSolanaAddress(address)) {
  console.error("Usage: npm --prefix backend run test:quicknode-wallet -- <public-solana-wallet-address>");
  process.exit(1);
}

const [solBalance, tokenAccounts, signatures] = await Promise.all([
  quickNodeClient.getBalance(address),
  quickNodeClient.getTokenAccountsByOwner(address),
  quickNodeClient.getSignaturesForAddress(address, { limit: 5 })
]);

console.log(JSON.stringify({
  address,
  solBalance,
  splTokenAccountCount: tokenAccounts.value.length,
  recentSignatures: signatures.map((item) => ({
    signature: item.signature,
    slot: item.slot,
    blockTime: item.blockTime
  }))
}, null, 2));
