import "../src/config/env.js";
import { walletBackfillService } from "../src/services/walletBackfillService.js";

const walletId = process.argv[2];
const limit = process.argv[3] ? Number(process.argv[3]) : 5;

if (!walletId) {
  console.error("Usage: npm --prefix backend run test:wallet-backfill -- <wallet-id-or-address> [limit]");
  process.exit(1);
}

console.log(JSON.stringify(await walletBackfillService.backfillWallet(walletId, { limit }), null, 2));
