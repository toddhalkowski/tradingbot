import { prisma } from "../client.js";

export const walletTrackingMetricRepository = {
  async create(input: {
    walletId?: string;
    eventSignature?: string;
    quicknodeFetchMs?: number;
    parseMs?: number;
    dexEnrichmentMs?: number;
    telegramMs?: number;
    dbSaveMs?: number;
    totalPipelineMs?: number;
  }) {
    await prisma.$executeRaw`
      INSERT INTO wallet_tracking_metrics (
        wallet_id, event_signature, quicknode_fetch_ms, parse_ms, dex_enrichment_ms, telegram_ms, db_save_ms, total_pipeline_ms
      )
      VALUES (
        ${input.walletId ?? null}::uuid, ${input.eventSignature ?? null}, ${input.quicknodeFetchMs ?? 0},
        ${input.parseMs ?? 0}, ${input.dexEnrichmentMs ?? 0}, ${input.telegramMs ?? 0},
        ${input.dbSaveMs ?? 0}, ${input.totalPipelineMs ?? 0}
      )
    `;
  }
};
