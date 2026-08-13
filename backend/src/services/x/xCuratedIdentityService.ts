import { prisma } from "../../db/client.js";
import { xApiClient } from "../../integrations/x/xApiClient.js";
import type { XUser } from "../../integrations/x/xApiTypes.js";
import { X_CURATED_ACCOUNTS } from "./xCuratedAccountWatchlist.js";

const REVERIFY_AFTER_MS = 7 * 24 * 60 * 60_000;

function key(username: string) {
  return username.replace(/^@/, "").toLowerCase();
}

function metadata(user: XUser) {
  return {
    currentUsername: user.username,
    displayName: user.name ?? null,
    accountCreatedAt: user.created_at ? new Date(user.created_at) : null,
    verified: user.verified ?? null,
    identityVerified: user.is_identity_verified ?? null,
    verifiedType: user.verified_type ?? null,
    protected: user.protected ?? null,
    followersCount: user.public_metrics?.followers_count ?? null,
    followingCount: user.public_metrics?.following_count ?? null,
    tweetCount: user.public_metrics?.tweet_count ?? null,
    listedCount: user.public_metrics?.listed_count ?? null
  };
}

export const xCuratedIdentityService = {
  async resolveDue() {
    for (const account of X_CURATED_ACCOUNTS) {
      await prisma.xCuratedAccountIdentity.upsert({
        where: { configuredUsername: key(account.username) },
        create: { configuredUsername: key(account.username), role: account.role },
        update: { role: account.role }
      });
    }
    const cutoff = new Date(Date.now() - REVERIFY_AFTER_MS);
    const due = await prisma.xCuratedAccountIdentity.findMany({
      where: {
        OR: [
          { lastVerifiedAt: null },
          { lastVerifiedAt: { lt: cutoff } },
          { resolutionStatus: { in: ["UNRESOLVED", "LOOKUP_FAILED"] } }
        ]
      }
    });
    if (!due.length) return { requested: 0, verified: 0, mismatched: 0, unresolved: 0 };

    let response;
    try {
      response = await xApiClient.getUsersByUsernames(due.map((row) => row.configuredUsername));
    } catch (error) {
      await prisma.xCuratedAccountIdentity.updateMany({
        where: { id: { in: due.map((row) => row.id) } },
        data: {
          resolutionStatus: "LOOKUP_FAILED",
          resolutionError: error instanceof Error ? error.message : "Unknown X identity lookup failure"
        }
      });
      throw error;
    }

    const returnedByUsername = new Map((response.data ?? []).map((user) => [key(user.username), user]));
    let verified = 0;
    let mismatched = 0;
    let unresolved = 0;
    for (const identity of due) {
      const user = returnedByUsername.get(identity.configuredUsername);
      if (!user) {
        unresolved += 1;
        await prisma.xCuratedAccountIdentity.update({
          where: { id: identity.id },
          data: {
            resolutionStatus: "NOT_FOUND",
            lastVerifiedAt: new Date(),
            resolutionError: "Username was not returned by X lookup."
          }
        });
        continue;
      }
      if (identity.stableAuthorId && identity.stableAuthorId !== user.id) {
        mismatched += 1;
        await prisma.xCuratedAccountIdentity.update({
          where: { id: identity.id },
          data: {
            resolutionStatus: "ID_MISMATCH",
            lastVerifiedAt: new Date(),
            mismatchDetectedAt: new Date(),
            resolutionError: `Configured handle now resolves to a different stable X user ID (${user.id}).`
          }
        });
        continue;
      }
      verified += 1;
      const now = new Date();
      await prisma.xCuratedAccountIdentity.update({
        where: { id: identity.id },
        data: {
          stableAuthorId: user.id,
          ...metadata(user),
          resolutionStatus: "VERIFIED",
          firstResolvedAt: identity.firstResolvedAt ?? now,
          lastVerifiedAt: now,
          resolutionError: null
        }
      });
      await prisma.xProfileReputation.upsert({
        where: { authorId: user.id },
        create: {
          authorId: user.id,
          username: user.username,
          watchlistGroup: "LEARNING",
          watchlistRole: identity.role,
          watchlistOrigin: "HANDPICKED",
          watchlistReason: "Stable X identity verified; evidence collection only."
        },
        update: {
          username: user.username,
          watchlistRole: identity.role,
          watchlistOrigin: "HANDPICKED",
          lastSeenAt: now
        }
      });
    }
    return { requested: due.length, verified, mismatched, unresolved };
  },

  async status() {
    const rows = await prisma.xCuratedAccountIdentity.groupBy({
      by: ["resolutionStatus"], _count: { _all: true }
    });
    return {
      byStatus: Object.fromEntries(rows.map((row) => [row.resolutionStatus, row._count._all])),
      trackingRequiresStableId: true,
      reverifyIntervalDays: 7
    };
  }
};
