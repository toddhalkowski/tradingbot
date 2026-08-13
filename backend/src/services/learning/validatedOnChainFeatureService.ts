import { prisma } from "../../db/client.js";

const REQUIRED_REFERENCE_SAMPLE = 50;

export const validatedOnChainFeatureService = {
  async forEntry(tokenAddress: string, observedParticipants: number | null) {
    const validations = await prisma.$queryRaw<Array<{
      participantTotal:number;participantMatches:number;ownershipTotal:number;ownershipMatches:number
    }>>`
      SELECT
        count(*) FILTER (WHERE upper(signal_type) SIMILAR TO '%(PARTICIPANT|BUYER|SELLER)%' AND is_match IS NOT NULL)::int AS "participantTotal",
        count(*) FILTER (WHERE upper(signal_type) SIMILAR TO '%(PARTICIPANT|BUYER|SELLER)%' AND is_match=true)::int AS "participantMatches",
        count(*) FILTER (WHERE upper(signal_type) SIMILAR TO '%(OWNERSHIP|CREATOR|HOLDER|CONNECTED)%' AND is_match IS NOT NULL)::int AS "ownershipTotal",
        count(*) FILTER (WHERE upper(signal_type) SIMILAR TO '%(OWNERSHIP|CREATOR|HOLDER|CONNECTED)%' AND is_match=true)::int AS "ownershipMatches"
      FROM helius_signal_validations
    `;
    const trusted = (type: string) => {
      const row=validations[0];
      const total=type==="PARTICIPANT_DIRECTION"?row?.participantTotal:row?.ownershipTotal;
      const matches=type==="PARTICIPANT_DIRECTION"?row?.participantMatches:row?.ownershipMatches;
      return Boolean(total && total>=REQUIRED_REFERENCE_SAMPLE && (matches??0)/total>=0.9);
    };
    const ownership = trusted("OWNERSHIP_CONCENTRATION")
      ? (await prisma.$queryRaw<Array<{ top10Change: unknown; confidence: string }>>`
          SELECT top_10_change AS "top10Change", signal_confidence AS confidence
          FROM token_onchain_observations
          WHERE lower(token_address)=lower(${tokenAddress}) AND signal_confidence IN ('MEDIUM','HIGH')
          ORDER BY observed_at DESC LIMIT 1
        `)[0] : null;
    return {
      actualUniqueParticipants5m: trusted("PARTICIPANT_DIRECTION") ? observedParticipants : null,
      validatedHolderConcentrationChange: ownership?.top10Change === null || ownership?.top10Change === undefined
        ? null : Number(ownership.top10Change),
      validation: {
        requiredReferenceSample: REQUIRED_REFERENCE_SAMPLE,
        participantTrusted: trusted("PARTICIPANT_DIRECTION"),
        ownershipTrusted: trusted("OWNERSHIP_CONCENTRATION")
      }
    };
  }
};
