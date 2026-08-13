import { Prisma } from "@prisma/client";
import { prisma } from "../db/client.js";
import { WALLET_EDGE_VERSION, walletEdgeExperimentService } from "./walletEdgeExperimentService.js";

export const walletEdgePromotionService = {
  async approvedWalletIds() {
    const rows=await prisma.$queryRaw<Array<{walletId:string}>>`
      SELECT wallet_id AS "walletId" FROM wallet_edge_promotion_approvals
      WHERE revoked_at IS NULL AND evidence_version=${WALLET_EDGE_VERSION}
    `;
    return new Set(rows.map((row)=>row.walletId));
  },
  async approve(walletId:string, approvedBy:string, notes?:string) {
    const summaries=await walletEdgeExperimentService.summary();
    const evidence=summaries.find((row)=>String((row as Record<string,unknown>).walletId)===walletId);
    if (!evidence || !(evidence.classification as {eligible:boolean}).eligible) {
      throw new Error("Wallet has not passed the prospective wallet-edge promotion gates.");
    }
    await prisma.$executeRaw`
      INSERT INTO wallet_edge_promotion_approvals(wallet_id,approved_by,evidence_version,evidence_snapshot_json,notes)
      VALUES (${walletId}::uuid,${approvedBy},${WALLET_EDGE_VERSION},${evidence as Prisma.InputJsonValue},${notes??null})
      ON CONFLICT(wallet_id) DO UPDATE SET approved_by=EXCLUDED.approved_by,evidence_version=EXCLUDED.evidence_version,
        evidence_snapshot_json=EXCLUDED.evidence_snapshot_json,approved_at=now(),revoked_at=NULL,notes=EXCLUDED.notes
    `;
    return {walletId,approved:true,evidenceVersion:WALLET_EDGE_VERSION,evidence};
  }
};
