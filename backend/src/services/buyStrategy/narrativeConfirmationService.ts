import { prisma } from "../../db/client.js";

export type NarrativeConfirmation = {
  confirmed: boolean;
  score: number | null;
  uniqueAuthorCount: number;
  displayName: string | null;
};

export const narrativeConfirmationService = {
  async getForToken(tokenAddress: string): Promise<NarrativeConfirmation> {
    const snapshot = await prisma.xNarrativeSnapshot.findFirst({
      where: {
        tokenAddresses: { has: tokenAddress },
        category: "token",
        uniqueAuthorCount: { gte: 2 },
        score: { gte: 50 },
        scamFlags: { isEmpty: true },
        createdAt: { gte: new Date(Date.now() - 12 * 60 * 60_000) }
      },
      orderBy: [{ score: "desc" }, { createdAt: "desc" }]
    });

    return {
      confirmed: Boolean(snapshot),
      score: snapshot?.score ?? null,
      uniqueAuthorCount: snapshot?.uniqueAuthorCount ?? 0,
      displayName: snapshot?.displayName ?? null
    };
  }
};
