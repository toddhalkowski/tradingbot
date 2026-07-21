import { prisma } from "../client.js";
import type { BuySignalReason } from "../../services/buyStrategy/types.js";

export const buySignalReasonRepository = {
  async createMany(buySignalId: string, reasons: BuySignalReason[]) {
    if (reasons.length === 0) return [];
    const created = [];
    for (const reason of reasons) {
      const rows = await prisma.$queryRaw<Array<{
        id: string;
        buySignalId: string;
        reasonType: string;
        severity: string;
        message: string;
        createdAt: Date;
      }>>`
        INSERT INTO buy_signal_reasons (buy_signal_id, reason_type, severity, message)
        VALUES (${buySignalId}::uuid, ${reason.reasonType}, ${reason.severity}, ${reason.message})
        RETURNING id, buy_signal_id AS "buySignalId", reason_type AS "reasonType", severity, message, created_at AS "createdAt"
      `;
      created.push({
        ...rows[0],
        createdAt: rows[0].createdAt.toISOString()
      });
    }
    return created;
  },

  async listForSignal(buySignalId: string) {
    const rows = await prisma.$queryRaw<Array<{
      id: string;
      buySignalId: string;
      reasonType: string;
      severity: string;
      message: string;
      createdAt: Date;
    }>>`
      SELECT id, buy_signal_id AS "buySignalId", reason_type AS "reasonType", severity, message, created_at AS "createdAt"
      FROM buy_signal_reasons
      WHERE buy_signal_id = ${buySignalId}::uuid
      ORDER BY created_at ASC
    `;
    return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
  }
};
