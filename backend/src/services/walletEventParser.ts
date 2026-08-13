import type { ParsedWalletEvent, SolanaReadTransaction } from "../integrations/solanaRead/solanaReadTypes.js";
import { classifyWalletActivity } from "../utils/transactionClassifier.js";
import { diffTokenBalances } from "../utils/tokenBalanceDiff.js";

function accountKeyToString(key: string | { pubkey?: string }) {
  return typeof key === "string" ? key : key.pubkey ?? "";
}

function solChangeForWallet(transaction: SolanaReadTransaction, walletAddress: string) {
  const accountKeys = transaction.transaction?.message?.accountKeys ?? [];
  const walletIndex = accountKeys.findIndex((key) => accountKeyToString(key) === walletAddress);
  if (walletIndex < 0) return 0;
  const pre = transaction.meta?.preBalances?.[walletIndex] ?? 0;
  const post = transaction.meta?.postBalances?.[walletIndex] ?? 0;
  return (post - pre) / 1_000_000_000;
}

function stableQuoteChange(tokenDeltas: ReturnType<typeof diffTokenBalances>) {
  const stableMints = new Map([
    ["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "USDC"],
    ["Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", "USDT"]
  ]);
  const quote = tokenDeltas.find((delta) => stableMints.has(delta.mint));
  return quote ? { valueUsd: Math.abs(quote.delta), symbol: stableMints.get(quote.mint) } : null;
}

export const walletEventParser = {
  parse(walletAddress: string, signature: string, transaction: SolanaReadTransaction): ParsedWalletEvent {
    const startedAt = Date.now();
    const tokenDeltas = diffTokenBalances(
      transaction.meta?.preTokenBalances ?? [],
      transaction.meta?.postTokenBalances ?? [],
      walletAddress
    );
    const solChange = solChangeForWallet(transaction, walletAddress);
    const classification = classifyWalletActivity(tokenDeltas, solChange, {
      logMessages: transaction.meta?.logMessages ?? []
    });
    const stableQuote = stableQuoteChange(tokenDeltas);

    return {
      eventType: classification.eventType,
      tokenMint: classification.token?.mint,
      amount: classification.token ? Math.abs(classification.token.delta) : undefined,
      solChange,
      quoteValueUsd: stableQuote?.valueUsd,
      quoteToken: stableQuote?.symbol,
      parserConfidence: classification.confidence,
      eventTime: transaction.blockTime ? new Date(transaction.blockTime * 1000) : undefined,
      signature,
      slot: transaction.slot,
      feeLamports: transaction.meta?.fee,
      raw: transaction,
      // Keep parsing intentionally deterministic and fast. The latency caller measures elapsed time.
    };
  },

  measureParse(walletAddress: string, signature: string, transaction: SolanaReadTransaction) {
    const startedAt = Date.now();
    return {
      event: this.parse(walletAddress, signature, transaction),
      parseMs: Date.now() - startedAt
    };
  }
};
