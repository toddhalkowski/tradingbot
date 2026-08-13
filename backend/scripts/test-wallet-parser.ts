import { walletEventParser } from "../src/services/walletEventParser.js";
import type { QuickNodeTransaction } from "../src/integrations/quicknode/quickNodeTypes.js";

const wallet = "11111111111111111111111111111111";
const tx: QuickNodeTransaction = {
  slot: 1,
  blockTime: Math.floor(Date.now() / 1000),
  meta: {
    err: null,
    fee: 5000,
    logMessages: ["Program log: Instruction: Swap"],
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

const parsed = walletEventParser.parse(wallet, "sample-signature", tx);
console.log(JSON.stringify(parsed, null, 2));
if (parsed.eventType !== "BUY" || parsed.parserConfidence < 90) {
  throw new Error("Confirmed swap should parse as a high-confidence buy.");
}

const administrative = structuredClone(tx);
administrative.meta!.logMessages = ["Program log: Instruction: MintTo"];
const administrativeParsed = walletEventParser.parse(wallet, "mint-signature", administrative);
if (administrativeParsed.eventType === "BUY" || administrativeParsed.eventType === "SELL") {
  throw new Error("Administrative token movement must not be classified as a trade.");
}

console.log("✅ Wallet parser distinguishes swaps from administrative token movement");
