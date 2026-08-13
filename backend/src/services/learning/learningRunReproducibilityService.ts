export type LearningRunReproducibilityRecord = {
  resultJson?: Record<string, unknown> | null;
  strategyHash?: string | null;
  featureSchemaVersion?: string | null;
  datasetHash?: string | null;
};

const REQUIRED_RESULT_KEYS = [
  "cohortThrough",
  "strategy",
  "dataset",
  "featureSchemaVersion",
  "performanceMetrics",
  "outcomeWalkForward",
  "entryRiskExperiment",
  "v5ProspectiveResearch",
  "suggestions"
] as const;

export function verifyLearningRunReproducibility(record: LearningRunReproducibilityRecord | null | undefined) {
  const missing: string[] = [];
  if (!record?.resultJson || typeof record.resultJson !== "object") {
    missing.push("resultJson");
  } else {
    for (const key of REQUIRED_RESULT_KEYS) {
      if (!(key in record.resultJson)) missing.push(`resultJson.${key}`);
    }
  }
  if (!record?.strategyHash) missing.push("strategyHash");
  if (!record?.datasetHash) missing.push("datasetHash");
  if (!record?.featureSchemaVersion) missing.push("featureSchemaVersion");

  const rollingWalkForward = record?.resultJson?.entryRiskExperiment &&
    typeof record.resultJson.entryRiskExperiment === "object"
    ? (record.resultJson.entryRiskExperiment as Record<string, unknown>).rollingWalkForward
    : null;
  if (!rollingWalkForward) missing.push("resultJson.entryRiskExperiment.rollingWalkForward");

  return {
    verified: missing.length === 0,
    missing,
    cohortThrough: typeof record?.resultJson?.cohortThrough === "string"
      ? record.resultJson.cohortThrough : null
  };
}
