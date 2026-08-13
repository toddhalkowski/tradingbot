import { prisma } from "../../db/client.js";

export const X_TIMING_MEASUREMENT_VERSION = "candidate-timeline-early-late-v2";
export type XTimingClassification =
  | "EARLY_DISCOVERY"
  | "BREAKOUT_CONFIRMATION"
  | "LATE_AMPLIFIER"
  | "PEAK_ADJACENT"
  | "COORDINATED_PROMOTER";

type TimingPoint = {
  observedAt: Date;
  priceUsd: number;
  volume5m: number;
  buys5m: number;
  sells5m: number;
  liquidityUsd: number | null;
  actualUniqueBuyers5m: number | null;
};

function percentChange(from: number, to: number) {
  return from > 0 ? (to - from) / from * 100 : 0;
}

export function calculateAuthorTiming(input: {
  mentionedAt: Date;
  points: TimingPoint[];
  coordinated: boolean;
  narrativeAccelerating?: boolean | null;
}) {
  const points = [...input.points].filter((point) => point.priceUsd > 0)
    .sort((a, b) => a.observedAt.getTime() - b.observedAt.getTime());
  const before = points.filter((point) => point.observedAt < input.mentionedAt);
  const after = points.filter((point) => point.observedAt >= input.mentionedAt);
  const anchor = [...points].sort((a, b) =>
    Math.abs(a.observedAt.getTime() - input.mentionedAt.getTime()) - Math.abs(b.observedAt.getTime() - input.mentionedAt.getTime())
  )[0];
  const anchorDistanceMinutes = anchor
    ? Math.abs(anchor.observedAt.getTime() - input.mentionedAt.getTime()) / 60_000
    : Number.POSITIVE_INFINITY;
  if (!anchor || anchorDistanceMinutes > 15 || after.length < 2) {
    return {
      classification: null as XTimingClassification | null,
      confidence: "INSUFFICIENT_DATA",
      snapshotCount: points.length,
      returnBeforePostPercent: null,
      minutesToBreakout: null,
      maxGainAfterPostPercent: null,
      maxDrawdownAfterPostPercent: null,
      minutesToPeak: null,
      reasons: ["No reliable snapshot within 15 minutes of the post or fewer than two post snapshots."]
    };
  }
  const baseline = before.at(0) ?? anchor;
  const returnBeforePostPercent = percentChange(baseline.priceUsd, anchor.priceUsd);
  const afterReturns = after.map((point) => ({ point, value: percentChange(anchor.priceUsd, point.priceUsd) }));
  const peak = afterReturns.reduce((best, row) => row.value > best.value ? row : best, afterReturns[0]);
  const trough = afterReturns.reduce((worst, row) => row.value < worst.value ? row : worst, afterReturns[0]);
  const anchorPressure = anchor.buys5m / Math.max(anchor.buys5m + anchor.sells5m, 1);
  const afterVolumePeak = Math.max(...after.map((point) => point.volume5m));
  const volumeAccelerated = afterVolumePeak >= Math.max(1_000, anchor.volume5m * 1.5);
  const anchorBuyerBreadth = typeof anchor.actualUniqueBuyers5m === "number" ? anchor.actualUniqueBuyers5m : null;
  const measuredBuyerPoints = after.filter((point) => typeof point.actualUniqueBuyers5m === "number");
  const buyerBreadthExpanded = anchorBuyerBreadth === null || !measuredBuyerPoints.length
    ? null
    : Math.max(...measuredBuyerPoints.map((point) => point.actualUniqueBuyers5m!)) >= Math.max(4, anchorBuyerBreadth * 1.25);
  const breakout = after.find((point) => {
    const pressure = point.buys5m / Math.max(point.buys5m + point.sells5m, 1);
    return percentChange(anchor.priceUsd, point.priceUsd) >= 8 &&
      point.volume5m >= Math.max(1_000, anchor.volume5m * 1.5) &&
      pressure >= 0.6 &&
      (anchor.liquidityUsd === null || point.liquidityUsd === null || point.liquidityUsd >= anchor.liquidityUsd * 0.9);
  });
  const minutesToBreakout = breakout
    ? Math.max(0, Math.round((breakout.observedAt.getTime() - input.mentionedAt.getTime()) / 60_000))
    : null;
  const minutesToPeak = Math.max(0, Math.round((peak.point.observedAt.getTime() - input.mentionedAt.getTime()) / 60_000));
  const reasons: string[] = [];
  let classification: XTimingClassification | null;
  if (input.coordinated) {
    classification = "COORDINATED_PROMOTER";
    reasons.push("The post participated in a measured coordinated-promotion cluster.");
  } else if ((returnBeforePostPercent >= 40 || minutesToPeak <= 15) && peak.value <= 15 && trough.value <= -10) {
    classification = "PEAK_ADJACENT";
    reasons.push("The mention arrived after a large prior move or very near a local peak, followed by material downside.");
  } else if (returnBeforePostPercent >= 30 || (!breakout && peak.value < 10 && trough.value <= -10)) {
    classification = "LATE_AMPLIFIER";
    reasons.push("The token had already moved materially or failed to produce a new breakout after the mention.");
  } else if (minutesToBreakout !== null && minutesToBreakout <= 15 && volumeAccelerated && buyerBreadthExpanded !== false) {
    classification = "BREAKOUT_CONFIRMATION";
    reasons.push(`The post coincided with a verified breakout within ${minutesToBreakout} minutes.`);
  } else if (minutesToBreakout !== null && volumeAccelerated && buyerBreadthExpanded !== false) {
    classification = "EARLY_DISCOVERY";
    reasons.push(`The post preceded the verified breakout by ${minutesToBreakout} minutes.`);
  } else {
    classification = null;
    reasons.push("The timeline did not prove either early discovery or late promotion; timing remains neutral.");
  }
  reasons.push(`Volume acceleration ${volumeAccelerated ? "confirmed" : "not confirmed"}.`);
  reasons.push(buyerBreadthExpanded === null
    ? "Trusted buyer-breadth data was unavailable and remained neutral."
    : `Broader buyer participation ${buyerBreadthExpanded ? "expanded" : "did not expand"}.`);
  reasons.push(input.narrativeAccelerating === null || input.narrativeAccelerating === undefined
    ? "Comparable narrative acceleration was unavailable and remained neutral."
    : `Same-token narrative acceleration ${input.narrativeAccelerating ? "increased" : "did not increase"}.`);
  reasons.push(`Pre-post return ${returnBeforePostPercent.toFixed(1)}%; post maximum ${peak.value.toFixed(1)}%; drawdown ${trough.value.toFixed(1)}%.`);
  return {
    classification,
    confidence: points.length >= 8 && before.length >= 2 ? "HIGH" : points.length >= 4 ? "MEDIUM" : "LOW",
    snapshotCount: points.length,
    returnBeforePostPercent,
    minutesToBreakout,
    maxGainAfterPostPercent: peak.value,
    maxDrawdownAfterPostPercent: trough.value,
    minutesToPeak,
    reasons
  };
}

async function timeline(tokenAddress: string, mentionedAt: Date) {
  const rows = await prisma.$queryRaw<Array<{
    observedAt: Date; priceUsd: { toString(): string }; volume5m: { toString(): string };
    buys5m: number; sells5m: number; liquidityUsd: { toString(): string } | null;
    actualUniqueBuyers5m: number | null;
  }>>`
    SELECT observed_at AS "observedAt", price_usd AS "priceUsd", volume_5m AS "volume5m",
      buys_5m AS "buys5m", sells_5m AS "sells5m", liquidity_usd AS "liquidityUsd",
      CASE WHEN snapshot_json ->> 'participantConfidence' IN ('MEDIUM', 'HIGH')
        AND COALESCE((snapshot_json ->> 'participantCoveragePercent5m')::float, 0) >= 50
        AND COALESCE((snapshot_json ->> 'participantPaginationTruncated')::boolean, false) = false
        THEN (snapshot_json ->> 'actualUniqueBuyers5m')::int END AS "actualUniqueBuyers5m"
    FROM candidate_market_snapshots
    WHERE lower(token_address) = lower(${tokenAddress})
      AND observed_at BETWEEN ${new Date(mentionedAt.getTime() - 60 * 60_000)}
        AND ${new Date(Math.min(Date.now(), mentionedAt.getTime() + 24 * 60 * 60_000))}
      AND price_usd IS NOT NULL
    ORDER BY observed_at ASC
  `;
  return rows.map((row) => ({
    observedAt: row.observedAt, priceUsd: Number(row.priceUsd.toString()), volume5m: Number(row.volume5m.toString()),
    buys5m: row.buys5m, sells5m: row.sells5m,
    liquidityUsd: row.liquidityUsd === null ? null : Number(row.liquidityUsd.toString()),
    actualUniqueBuyers5m: row.actualUniqueBuyers5m
  }));
}

async function narrativeAcceleration(tokenAddress: string, mentionedAt: Date) {
  const rows = await prisma.$queryRaw<Array<{ createdAt: Date; mentionCount: number; uniqueAuthorCount: number }>>`
    SELECT created_at AS "createdAt", mention_count AS "mentionCount", unique_author_count AS "uniqueAuthorCount"
    FROM x_narrative_snapshots
    WHERE ${tokenAddress} = ANY(token_addresses)
      AND created_at BETWEEN ${new Date(mentionedAt.getTime() - 12 * 3_600_000)}
        AND ${new Date(mentionedAt.getTime() + 12 * 3_600_000)}
    ORDER BY created_at ASC
  `;
  const before = rows.filter((row) => row.createdAt < mentionedAt).at(-1);
  const after = rows.find((row) => row.createdAt >= mentionedAt);
  if (!before || !after) return null;
  return after.mentionCount > before.mentionCount && after.uniqueAuthorCount > before.uniqueAuthorCount;
}

export const xAuthorTimingService = {
  async measureCall(callId: string) {
    const call = await prisma.xProfileTokenCall.findUnique({
      where: { id: callId }, include: { post: { select: { coordinationFlags: true } } }
    });
    if (!call) return null;
    const result = calculateAuthorTiming({
      mentionedAt: call.mentionedAt,
      points: await timeline(call.tokenAddress, call.mentionedAt),
      coordinated: call.post.coordinationFlags.length > 0,
      narrativeAccelerating: await narrativeAcceleration(call.tokenAddress, call.mentionedAt)
    });
    await prisma.xProfileTokenCall.update({
      where: { id: call.id },
      data: {
        returnBeforePostPercent: result.returnBeforePostPercent,
        minutesToBreakout: result.minutesToBreakout,
        maxGainAfterPostPercent: result.maxGainAfterPostPercent,
        maxDrawdownAfterPostPercent: result.maxDrawdownAfterPostPercent,
        minutesToPeak: result.minutesToPeak,
        timingClassification: result.classification,
        timingConfidence: result.confidence,
        timingSnapshotCount: result.snapshotCount,
        timingReasons: result.reasons,
        timingMeasurementVersion: X_TIMING_MEASUREMENT_VERSION,
        timingMeasuredAt: new Date()
      }
    });
    return result;
  },

  async repairHistorical(limit = 10_000) {
    const calls = await prisma.xProfileTokenCall.findMany({ orderBy: { mentionedAt: "asc" }, take: limit, select: { id: true } });
    let classified = 0;
    let incomplete = 0;
    for (const call of calls) {
      const result = await this.measureCall(call.id);
      if (result?.classification) classified += 1;
      else incomplete += 1;
    }
    return { checked: calls.length, classified, incomplete, measurementVersion: X_TIMING_MEASUREMENT_VERSION };
  }
};
