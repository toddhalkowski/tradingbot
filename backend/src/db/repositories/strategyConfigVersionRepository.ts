import { Prisma } from "@prisma/client";
import { getBuyStrategyConfig } from "../../config/buyStrategyConfig.js";
import { getPaperTradingConfig } from "../../config/paperTradingConfig.js";
import { prisma } from "../client.js";

function mapRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    version: Number(row.version),
    name: String(row.name),
    description: row.description ? String(row.description) : null,
    configJson: row.configJson as Record<string, unknown>,
    source: String(row.source),
    status: String(row.status),
    createdFromVersionId: row.createdFromVersionId ? String(row.createdFromVersionId) : null,
    createdReason: row.createdReason ? String(row.createdReason) : null,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    activatedAt: row.activatedAt instanceof Date ? row.activatedAt.toISOString() : null,
    deactivatedAt: row.deactivatedAt instanceof Date ? row.deactivatedAt.toISOString() : null,
    approvedBy: row.approvedBy ? String(row.approvedBy) : null,
    notes: row.notes ? String(row.notes) : null
  };
}

const selectConfigVersion = `
  id, version, name, description, config_json AS "configJson", source, status,
  created_from_version_id AS "createdFromVersionId", created_reason AS "createdReason",
  created_at AS "createdAt", activated_at AS "activatedAt", deactivated_at AS "deactivatedAt",
  approved_by AS "approvedBy", notes
`;

export const strategyConfigVersionRepository = {
  async getActive() {
    const rows = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT ${selectConfigVersion}
       FROM strategy_config_versions
       WHERE status = 'ACTIVE'
       ORDER BY version DESC
       LIMIT 1`
    );
    return rows[0] ? mapRow(rows[0]) : null;
  },

  async getById(id: string) {
    const rows = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT ${selectConfigVersion}
       FROM strategy_config_versions
       WHERE id = $1::uuid
       LIMIT 1`,
      id
    );
    return rows[0] ? mapRow(rows[0]) : null;
  },

  async list(limit = 50) {
    const rows = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT ${selectConfigVersion}
       FROM strategy_config_versions
       ORDER BY version DESC
       LIMIT $1`,
      Math.min(limit, 100)
    );
    return rows.map(mapRow);
  },

  async ensureActiveDefault() {
    const active = await this.getActive();
    if (active) return active;
    const config = {
      buyStrategy: getBuyStrategyConfig(),
      paperTrading: getPaperTradingConfig(),
      guardrails: {
        realTradingEnabled: false,
        maxPositionSizeUsd: 20,
        manualPromotionRequired: true
      }
    };
    const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      INSERT INTO strategy_config_versions (version, name, description, config_json, source, status, created_reason, activated_at)
      VALUES (
        1,
        'Paper Strategy v1',
        'Baseline version created from current environment-driven buy and paper-trading configuration.',
        ${config as Prisma.InputJsonValue},
        'system',
        'ACTIVE',
        'Initial learning baseline',
        now()
      )
      ON CONFLICT (version) DO UPDATE SET status = 'ACTIVE'
      RETURNING
        id, version, name, description, config_json AS "configJson", source, status,
        created_from_version_id AS "createdFromVersionId", created_reason AS "createdReason",
        created_at AS "createdAt", activated_at AS "activatedAt", deactivated_at AS "deactivatedAt",
        approved_by AS "approvedBy", notes
    `;
    return mapRow(rows[0]);
  },

  async ensureActiveRelease(input: {
    releaseKey: string;
    name: string;
    description: string;
    createdReason: string;
  }) {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.$queryRawUnsafe<Array<Record<string, unknown>>>(
        `SELECT ${selectConfigVersion}
         FROM strategy_config_versions
         WHERE config_json->>'releaseKey' = $1
         ORDER BY version DESC
         LIMIT 1`,
        input.releaseKey
      );
      if (existing[0]) {
        const release = mapRow(existing[0]);
        if (release.status !== "ACTIVE") {
          await tx.$executeRaw`UPDATE strategy_config_versions SET status = 'RETIRED', deactivated_at = now() WHERE status = 'ACTIVE'`;
          const activated = await tx.$queryRawUnsafe<Array<Record<string, unknown>>>(
            `UPDATE strategy_config_versions
             SET status = 'ACTIVE', activated_at = COALESCE(activated_at, now()), deactivated_at = NULL
             WHERE id = $1::uuid
             RETURNING ${selectConfigVersion}`,
            release.id
          );
          return mapRow(activated[0]);
        }
        return release;
      }

      const current = await tx.$queryRawUnsafe<Array<Record<string, unknown>>>(
        `SELECT ${selectConfigVersion}
         FROM strategy_config_versions
         WHERE status = 'ACTIVE'
         ORDER BY version DESC
         LIMIT 1`
      );
      const currentId = current[0] ? String(current[0].id) : null;
      const config = {
        releaseKey: input.releaseKey,
        buyStrategy: getBuyStrategyConfig(),
        paperTrading: getPaperTradingConfig(),
        guardrails: {
          recognizedSetupRequired: true,
          pullbackReentryEnabled: false,
          realTradingEnabled: false,
          maxPositionSizeUsd: 20,
          manualPromotionRequired: true
        }
      };

      await tx.$executeRaw`UPDATE strategy_config_versions SET status = 'RETIRED', deactivated_at = now() WHERE status = 'ACTIVE'`;
      const rows = await tx.$queryRaw<Array<Record<string, unknown>>>`
        INSERT INTO strategy_config_versions (
          version, name, description, config_json, source, status,
          created_from_version_id, created_reason, activated_at
        )
        VALUES (
          COALESCE((SELECT max(version) + 1 FROM strategy_config_versions), 1),
          ${input.name},
          ${input.description},
          ${config as Prisma.InputJsonValue},
          'system_release',
          'ACTIVE',
          ${currentId}::uuid,
          ${input.createdReason},
          now()
        )
        RETURNING
          id, version, name, description, config_json AS "configJson", source, status,
          created_from_version_id AS "createdFromVersionId", created_reason AS "createdReason",
          created_at AS "createdAt", activated_at AS "activatedAt", deactivated_at AS "deactivatedAt",
          approved_by AS "approvedBy", notes
      `;
      return mapRow(rows[0]);
    });
  },

  async createDraft(input: {
    name: string;
    description?: string | null;
    configJson: Record<string, unknown>;
    source: string;
    createdFromVersionId?: string | null;
    createdReason?: string | null;
    status?: string;
  }) {
    const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      INSERT INTO strategy_config_versions (
        version, name, description, config_json, source, status, created_from_version_id, created_reason
      )
      VALUES (
        COALESCE((SELECT max(version) + 1 FROM strategy_config_versions), 1),
        ${input.name},
        ${input.description ?? null},
        ${input.configJson as Prisma.InputJsonValue},
        ${input.source},
        ${input.status ?? "DRAFT"},
        ${input.createdFromVersionId ?? null}::uuid,
        ${input.createdReason ?? null}
      )
      RETURNING
        id, version, name, description, config_json AS "configJson", source, status,
        created_from_version_id AS "createdFromVersionId", created_reason AS "createdReason",
        created_at AS "createdAt", activated_at AS "activatedAt", deactivated_at AS "deactivatedAt",
        approved_by AS "approvedBy", notes
    `;
    return mapRow(rows[0]);
  },

  async markStatus(id: string, status: string, notes?: string | null) {
    const rows = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `UPDATE strategy_config_versions
       SET status = $2,
           activated_at = CASE WHEN $2 = 'ACTIVE' THEN now() ELSE activated_at END,
           deactivated_at = CASE WHEN $2 IN ('RETIRED', 'ROLLED_BACK') THEN now() ELSE deactivated_at END,
           notes = COALESCE($3, notes)
       WHERE id = $1::uuid
       RETURNING ${selectConfigVersion}`,
      id,
      status,
      notes ?? null
    );
    return rows[0] ? mapRow(rows[0]) : null;
  },

  async activate(id: string) {
    return prisma.$transaction(async (tx) => {
      await tx.$executeRaw`UPDATE strategy_config_versions SET status = 'RETIRED', deactivated_at = now() WHERE status = 'ACTIVE'`;
      const rows = await tx.$queryRawUnsafe<Array<Record<string, unknown>>>(
        `UPDATE strategy_config_versions
         SET status = 'ACTIVE', activated_at = now()
         WHERE id = $1::uuid
         RETURNING ${selectConfigVersion}`,
        id
      );
      return rows[0] ? mapRow(rows[0]) : null;
    });
  }
};
