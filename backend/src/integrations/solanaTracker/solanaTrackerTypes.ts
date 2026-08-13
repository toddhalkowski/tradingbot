export type SolanaTrackerWalletCandidate = {
  wallet: string;
  source: string;
  scoreHint: number;
  pnlUsd: number | null;
  roiPercent: number | null;
  winRate: number | null;
  tradeCount: number | null;
  raw: unknown;
};

export type SolanaTrackerTokenRisk = {
  riskScore: number | null;
  rugged: boolean | null;
  risks: string[];
  holderCount: number | null;
  topHolderPercent: number | null;
  creatorAddress: string | null;
  creatorHoldingPercent: number | null;
  creatorRisk: "HIGH" | "ELEVATED" | "LOW" | "UNKNOWN";
  connectedWalletCount: number | null;
  connectedWalletPercent: number | null;
  connectedWalletRisk: "HIGH" | "ELEVATED" | "LOW" | "UNKNOWN";
  raw: unknown;
};

export type SolanaTrackerHealth = {
  configured: boolean;
  enabled: boolean;
  online: boolean;
  message?: string;
  latencyMs?: number;
};
