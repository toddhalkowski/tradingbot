import { Prisma } from "@prisma/client";
import { prisma } from "../client.js";

export const candidateMarketSnapshotRepository = {
  async history(tokenAddress: string, sinceMinutes = 45, limit = 20) {
    return prisma.$queryRaw<Array<{
      observedAt: Date;
      priceUsd: { toString(): string } | null;
      liquidityUsd: { toString(): string } | null;
      volume5m: { toString(): string };
      buys5m: number;
      sells5m: number;
      solRegime: string;
      memeMarketRegime: string;
      snapshotJson: Record<string, unknown>;
    }>>`
      SELECT observed_at AS "observedAt", price_usd AS "priceUsd",
        liquidity_usd AS "liquidityUsd", volume_5m AS "volume5m",
        buys_5m AS "buys5m", sells_5m AS "sells5m",
        sol_regime AS "solRegime", meme_market_regime AS "memeMarketRegime",
        snapshot_json AS "snapshotJson"
      FROM candidate_market_snapshots
      WHERE lower(token_address) = lower(${tokenAddress})
        AND observed_at >= now() - make_interval(mins => ${sinceMinutes}::int)
      ORDER BY observed_at ASC
      LIMIT ${limit}
    `;
  },

  async recent(tokenAddress: string) {
    const rows = await prisma.$queryRaw<Array<{
      holderCount: number | null;
      actualUniqueParticipants5m: number | null;
      participantSampleSize: number;
      participantSource: string;
      participantConfidence: string | null;
      participantCoveragePercent5m: number | null;
      participantPaginationTruncated: boolean | null;
      observedAt: Date;
    }>>`
      SELECT holder_count AS "holderCount",
        actual_unique_participants_5m AS "actualUniqueParticipants5m",
        participant_sample_size AS "participantSampleSize",
        participant_source AS "participantSource",
        snapshot_json ->> 'participantConfidence' AS "participantConfidence",
        CASE WHEN snapshot_json ? 'participantCoveragePercent5m'
          THEN (snapshot_json ->> 'participantCoveragePercent5m')::float END AS "participantCoveragePercent5m",
        CASE WHEN snapshot_json ? 'participantPaginationTruncated'
          THEN (snapshot_json ->> 'participantPaginationTruncated')::boolean END AS "participantPaginationTruncated",
        observed_at AS "observedAt"
      FROM candidate_market_snapshots
      WHERE lower(token_address) = lower(${tokenAddress})
      ORDER BY observed_at DESC
      LIMIT 1
    `;
    return rows[0] ?? null;
  },

  async persist(input: {
    tokenAddress: string;
    pairAddress: string;
    priceUsd: number | null;
    marketCapUsd: number | null;
    liquidityUsd: number | null;
    volume5m: number;
    buys5m: number;
    sells5m: number;
    actualUniqueParticipants5m: number | null;
    participantSampleSize: number;
    participantSource: string;
    trackedUniqueBuyers15m: number;
    trackedUniqueSellers15m: number;
    holderCount: number | null;
    holderChange: number | null;
    holderFlow: string;
    tokenRegime: string;
    solRegime: string;
    memeMarketRegime: string;
    creatorRisk: string;
    connectedWalletRisk: string;
    snapshotJson: Record<string, unknown>;
  }) {
    return prisma.$executeRaw`
      INSERT INTO candidate_market_snapshots (
        token_address, pair_address, price_usd, market_cap_usd, liquidity_usd,
        volume_5m, buys_5m, sells_5m, actual_unique_participants_5m,
        participant_sample_size, participant_source,
        tracked_unique_buyers_15m, tracked_unique_sellers_15m,
        holder_count, holder_change, holder_flow, token_regime, sol_regime,
        meme_market_regime, creator_risk, connected_wallet_risk, snapshot_json
      )
      SELECT
        ${input.tokenAddress}, ${input.pairAddress}, ${input.priceUsd}, ${input.marketCapUsd},
        ${input.liquidityUsd}, ${input.volume5m}, ${input.buys5m}, ${input.sells5m},
        ${input.actualUniqueParticipants5m}, ${input.participantSampleSize}, ${input.participantSource},
        ${input.trackedUniqueBuyers15m},
        ${input.trackedUniqueSellers15m}, ${input.holderCount}, ${input.holderChange},
        ${input.holderFlow}, ${input.tokenRegime}, ${input.solRegime},
        ${input.memeMarketRegime}, ${input.creatorRisk}, ${input.connectedWalletRisk},
        ${input.snapshotJson as Prisma.InputJsonValue}
      WHERE NOT EXISTS (
        SELECT 1 FROM candidate_market_snapshots
        WHERE lower(token_address) = lower(${input.tokenAddress})
          AND observed_at >= now() - interval '3 minutes'
      )
    `;
  }
};
