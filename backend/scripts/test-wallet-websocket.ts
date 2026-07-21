import "../src/config/env.js";
import { quickNodeWebSocketManager } from "../src/integrations/quicknode/quickNodeWebSocket.js";
import { isValidSolanaAddress } from "../src/utils/solanaAddress.js";

const address = process.argv[2];
if (!address || !isValidSolanaAddress(address)) {
  console.error("Usage: npm --prefix backend run test:wallet-websocket -- <public-solana-wallet-address>");
  process.exit(1);
}

quickNodeWebSocketManager.subscribeToWalletLogs(address, (event) => {
  console.log(JSON.stringify(event, null, 2));
});

console.log(`Subscribed to wallet logs for ${address}. Press Ctrl+C to stop.`);
