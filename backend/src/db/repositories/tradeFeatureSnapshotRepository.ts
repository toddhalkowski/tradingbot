import { Prisma } from "@prisma/client";
import { prisma } from "../client.js";

export const tradeFeatureSnapshotRepository = {
  async upsert(input: {
    paperPositionId: string;
    buySignalId?: string | null;
    strategyConfigVersionId?: string | null;
    tokenAddress: string;
    pairAddress: string;
    snapshotType: string;
    featuresJson: Record<string, unknown>;
    marketFeaturesJson: Record<string, unknown>;
    smartWalletFeaturesJson: Record<string, unknown>;
    strategyFeaturesJson: Record<string, unknown>;
    riskFeaturesJson: Record<string, unknown>;
  }) {
    const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      INSERT INTO trade_feature_snapshots (
        paper_position_id, buy_signal_id, strategy_config_version_id, token_address, pair_address, snapshot_type,
        features_json, market_features_json, smart_wallet_features_json, strategy_features_json, risk_features_json
      )
      VALUES (
        ${input.paperPositionId}::uuid,
        ${input.buySignalId ?? null}::uuid,
        ${input.strategyConfigVersionId ?? null}::uuid,
        ${input.tokenAddress},
        ${input.pairAddress},
        ${input.snapshotType},
        ${input.featuresJson as Prisma.InputJsonValue},
        ${input.marketFeaturesJson as Prisma.InputJsonValue},
        ${input.smartWalletFeaturesJson as Prisma.InputJsonValue},
        ${input.strategyFeaturesJson as Prisma.InputJsonValue},
        ${input.riskFeaturesJson as Prisma.InputJsonValue}
      )
      ON CONFLICT (paper_position_id, snapshot_type) DO UPDATE SET
        features_json = EXCLUDED.features_json,
        market_features_json = EXCLUDED.market_features_json,
        smart_wallet_features_json = EXCLUDED.smart_wallet_features_json,
        strategy_features_json = EXCLUDED.strategy_features_json,
        risk_features_json = EXCLUDED.risk_features_json
      RETURNING id, created_at AS "createdAt"
    `;
    return rows[0];
  },

  async findEntryForPosition(paperPositionId: string) {
    const rows = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT id, paper_position_id AS "paperPositionId", buy_signal_id AS "buySignalId",
        strategy_config_version_id AS "strategyConfigVersionId", token_address AS "tokenAddress",
        pair_address AS "pairAddress", snapshot_type AS "snapshotType", features_json AS "featuresJson",
        market_features_json AS "marketFeaturesJson", smart_wallet_features_json AS "smartWalletFeaturesJson",
        strategy_features_json AS "strategyFeaturesJson", risk_features_json AS "riskFeaturesJson",
        created_at AS "createdAt"
       FROM trade_feature_snapshots
       WHERE paper_position_id = $1::uuid AND snapshot_type = 'ENTRY'
       LIMIT 1`,
      paperPositionId
    );
    return rows[0] ?? null;
  }
};
