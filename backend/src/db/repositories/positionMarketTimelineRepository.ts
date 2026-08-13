import { Prisma } from "@prisma/client";
import { prisma } from "../client.js";

export const positionMarketTimelineRepository = {
  async append(input: {
    paperPositionId: string;
    tokenAddress: string;
    pairAddress: string;
    observedAt: Date;
    eventType?: string;
    marketSnapshot: Record<string, unknown>;
    intelligence?: Record<string, unknown>;
    participantContext?: Record<string, unknown>;
    source: string;
    sourceObservationId?: string | null;
  }) {
    return prisma.$executeRaw`
      INSERT INTO position_market_timeline (
        paper_position_id, token_address, pair_address, observed_at, sequence_number,
        event_type, market_snapshot_json, intelligence_json, participant_context_json,
        source, source_observation_id
      )
      SELECT
        ${input.paperPositionId}::uuid, ${input.tokenAddress}, ${input.pairAddress},
        ${input.observedAt}, COALESCE((
          SELECT MAX(sequence_number) + 1
          FROM position_market_timeline
          WHERE paper_position_id = ${input.paperPositionId}::uuid
        ), 1),
        ${input.eventType ?? "MARKET_OBSERVATION"},
        ${input.marketSnapshot as Prisma.InputJsonValue},
        ${(input.intelligence ?? {}) as Prisma.InputJsonValue},
        ${(input.participantContext ?? {}) as Prisma.InputJsonValue},
        ${input.source}, ${input.sourceObservationId ?? null}::uuid
      ON CONFLICT DO NOTHING
    `;
  },

  async list(paperPositionId: string) {
    return prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT id, paper_position_id AS "paperPositionId", token_address AS "tokenAddress",
        pair_address AS "pairAddress", observed_at AS "observedAt",
        sequence_number AS "sequenceNumber", event_type AS "eventType",
        market_snapshot_json AS "marketSnapshot", intelligence_json AS "intelligence",
        participant_context_json AS "participantContext", source,
        source_observation_id AS "sourceObservationId"
      FROM position_market_timeline
      WHERE paper_position_id = ${paperPositionId}::uuid
      ORDER BY sequence_number ASC
    `;
  }
};
