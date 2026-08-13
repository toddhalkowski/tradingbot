import { Prisma } from "@prisma/client";
import { prisma } from "../../db/client.js";
import type { EntryRiskTrainingRow } from "../../db/repositories/entryRiskModelRepository.js";

const n = (value: unknown) => Number.isFinite(Number(value)) ? Number(value) : 0;

export const learningSourceValueService = {
  async evaluateAndPersist(input: { strategyConfigVersionId: string; datasetHash: string; rows: EntryRiskTrainingRow[] }) {
    const sources = [
      { name: "DEX", present: () => true, estimatedCostUsd: 0 },
      { name: "X", present: (f: Record<string, unknown>) => Boolean(f.narrativeConfirmed || f.xExactTokenEvidence), estimatedCostUsd: 0 },
      { name: "WALLETS", present: (f: Record<string, unknown>) => n(f.smartWalletBuys30m)>0, estimatedCostUsd: 0 },
      { name: "HELIUS_PARTICIPANTS", present: (f: Record<string, unknown>) => f.actualUniqueParticipants5m!==null && f.actualUniqueParticipants5m!==undefined, estimatedCostUsd: 0 },
      { name: "HELIUS_OWNERSHIP", present: (f: Record<string, unknown>) => f.validatedHolderConcentrationChange!==null && f.validatedHolderConcentrationChange!==undefined, estimatedCostUsd: 0 },
      { name: "MARKET_REGIME", present: (f: Record<string, unknown>) => Boolean(f.learningRegimeKey && !String(f.learningRegimeKey).includes("UNKNOWN")), estimatedCostUsd: 0 }
    ];
    const results = [];
    for (const source of sources) {
      const withSource = input.rows.filter((row) => source.present(row.featuresJson));
      const withoutSource = input.rows.filter((row) => !source.present(row.featuresJson));
      const average = (rows: EntryRiskTrainingRow[]) => rows.length
        ? rows.reduce((sum,row)=>sum+n(row.finalReturnPercent),0)/rows.length : null;
      const severe = (rows: EntryRiskTrainingRow[]) => rows.length
        ? rows.filter((row)=>n(row.finalReturnPercent)<=-20).length/rows.length*100 : null;
      const withNet=average(withSource), withoutNet=average(withoutSource);
      const result = {
        source: source.name, sampleCount: withSource.length,
        coveragePercent: input.rows.length ? withSource.length/input.rows.length*100 : 0,
        netReturnWithSourcePercent: withNet, netReturnWithoutSourcePercent: withoutNet,
        severeLossWithSourcePercent: severe(withSource), severeLossWithoutSourcePercent: severe(withoutSource),
        incrementalValuePercent: withNet!==null&&withoutNet!==null?withNet-withoutNet:null,
        estimatedCostUsd: source.estimatedCostUsd,
        status: withSource.length>=25&&withoutSource.length>=25?"RESEARCH_READY":"INSUFFICIENT_DATA"
      };
      await prisma.$executeRaw`
        INSERT INTO learning_source_value_results (strategy_config_version_id,dataset_hash,source_name,
          sample_count,coverage_percent,net_return_with_source_percent,net_return_without_source_percent,
          severe_loss_with_source_percent,severe_loss_without_source_percent,incremental_value_percent,
          estimated_cost_usd,cost_per_useful_observation_usd,status,result_json)
        VALUES (${input.strategyConfigVersionId}::uuid,${input.datasetHash},${source.name},${withSource.length},
          ${result.coveragePercent},${withNet},${withoutNet},${result.severeLossWithSourcePercent},
          ${result.severeLossWithoutSourcePercent},${result.incrementalValuePercent},${source.estimatedCostUsd},
          ${withSource.length?source.estimatedCostUsd/withSource.length:null},${result.status},
          ${result as unknown as Prisma.InputJsonValue})
        ON CONFLICT (strategy_config_version_id,dataset_hash,source_name) DO UPDATE SET
          sample_count=EXCLUDED.sample_count,coverage_percent=EXCLUDED.coverage_percent,
          result_json=EXCLUDED.result_json,status=EXCLUDED.status
      `;
      results.push(result);
    }
    return results;
  }
};
