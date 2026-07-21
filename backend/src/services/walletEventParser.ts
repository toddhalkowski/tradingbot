import type { ParsedWalletEvent, QuickNodeTransaction } from "../integrations/quicknode/quickNodeTypes.js";
import { classifyWalletActivity } from "../utils/transactionClassifier.js";
import { diffTokenBalances } from "../utils/tokenBalanceDiff.js";

function accountKeyToString(key: string | { pubkey?: string }) {
  return typeof key === "string" ? key : key.pubkey ?? "";
}

function solChangeForWallet(transaction: QuickNodeTransaction, walletAddress: string) {
  const accountKeys = transaction.transaction?.message?.accountKeys ?? [];
  const walletIndex = accountKeys.findIndex((key) => accountKeyToString(key) === walletAddress);
  if (walletIndex < 0) return 0;
  const pre = transaction.meta?.preBalances?.[walletIndex] ?? 0;
  const post = transaction.meta?.postBalances?.[walletIndex] ?? 0;
  return (post - pre) / 1_000_000_000;
}

export const walletEventParser = {
  parse(walletAddress: string, signature: string, transaction: QuickNodeTransaction): ParsedWalletEvent {
    const startedAt = Date.now();
    const tokenDeltas = diffTokenBalances(
      transaction.meta?.preTokenBalances ?? [],
      transaction.meta?.postTokenBalances ?? [],
      walletAddress
    );
    const solChange = solChangeForWallet(transaction, walletAddress);
    const classification = classifyWalletActivity(tokenDeltas, solChange);

    return {
      eventType: classification.eventType,
      tokenMint: classification.token?.mint,
      amount: classification.token ? Math.abs(classification.token.delta) : undefined,
      solChange,
      parserConfidence: classification.confidence,
      eventTime: transaction.blockTime ? new Date(transaction.blockTime * 1000) : undefined,
      signature,
      slot: transaction.slot,
      feeLamports: transaction.meta?.fee,
      raw: transaction,
      // Keep parsing intentionally deterministic and fast. The latency caller measures elapsed time.
    };
  },

  measureParse(walletAddress: string, signature: string, transaction: QuickNodeTransaction) {
    const startedAt = Date.now();
    return {
      event: this.parse(walletAddress, signature, transaction),
      parseMs: Date.now() - startedAt
    };
  }
};
