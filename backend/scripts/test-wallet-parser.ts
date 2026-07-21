import { walletEventParser } from "../src/services/walletEventParser.js";
import type { QuickNodeTransaction } from "../src/integrations/quicknode/quickNodeTypes.js";

const wallet = "11111111111111111111111111111111";
const tx: QuickNodeTransaction = {
  slot: 1,
  blockTime: Math.floor(Date.now() / 1000),
  meta: {
    err: null,
    fee: 5000,
    preBalances: [2_000_000_000],
    postBalances: [1_500_000_000],
    preTokenBalances: [],
    postTokenBalances: [{
      mint: "TokenMint111111111111111111111111111111111",
      owner: wallet,
      uiTokenAmount: { amount: "1000000", decimals: 6, uiAmount: 1, uiAmountString: "1" }
    }]
  },
  transaction: {
    signatures: ["sample-signature"],
    message: {
      accountKeys: [wallet]
    }
  }
};

console.log(JSON.stringify(walletEventParser.parse(wallet, "sample-signature", tx), null, 2));
