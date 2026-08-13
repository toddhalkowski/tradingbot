export type QuickNodeCommitment = "processed" | "confirmed" | "finalized";

export type QuickNodeRpcResponse<T> = {
  jsonrpc: "2.0";
  id: string | number;
  result?: T;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
};

export type QuickNodeSignatureInfo = {
  signature: string;
  slot: number;
  err: unknown | null;
  memo: string | null;
  blockTime: number | null;
  confirmationStatus?: string;
};

export type QuickNodeTokenAccount = {
  pubkey: string;
  account: {
    data: {
      parsed?: {
        info?: {
          mint?: string;
          tokenAmount?: {
            amount?: string;
            decimals?: number;
            uiAmount?: number | null;
            uiAmountString?: string;
          };
        };
      };
    };
  };
};

export type QuickNodeTokenAccountsResult = {
  context: { slot: number };
  value: QuickNodeTokenAccount[];
};

export type QuickNodeTransaction = {
  slot?: number;
  blockTime?: number | null;
  meta?: {
    err?: unknown | null;
    fee?: number;
    preBalances?: number[];
    postBalances?: number[];
    preTokenBalances?: QuickNodeTokenBalance[];
    postTokenBalances?: QuickNodeTokenBalance[];
    logMessages?: string[];
  } | null;
  transaction?: {
    signatures?: string[];
    message?: {
      accountKeys?: Array<string | { pubkey?: string; signer?: boolean; writable?: boolean }>;
      instructions?: unknown[];
    };
  };
};

export type QuickNodeTokenBalance = {
  accountIndex?: number;
  mint: string;
  owner?: string;
  programId?: string;
  uiTokenAmount?: {
    amount?: string;
    decimals?: number;
    uiAmount?: number | null;
    uiAmountString?: string;
  };
};

export type WalletEventType =
  | "BUY"
  | "SELL"
  | "SWAP"
  | "TRANSFER_IN"
  | "TRANSFER_OUT"
  | "TOKEN_RECEIVE"
  | "TOKEN_SEND"
  | "SOL_RECEIVE"
  | "SOL_SEND"
  | "UNKNOWN";

export type ParsedWalletEvent = {
  eventType: WalletEventType;
  tokenMint?: string;
  amount?: number;
  solChange?: number;
  quoteValueUsd?: number;
  quoteToken?: string;
  parserConfidence: number;
  eventTime?: Date;
  signature: string;
  slot?: number;
  feeLamports?: number;
  raw: QuickNodeTransaction;
};
