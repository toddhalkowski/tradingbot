import { prisma } from "../db/client.js";
import { env } from "../config/env.js";

export type CandidatePoolLane =
  | "REGULAR" | "V3" | "V4_SHADOW" | "V5_WARMUP" | "V8_LOW_CAP_WARMUP"
  | "X_EXACT_SHADOW" | "WALLET_MINT_SHADOW";

export type CandidatePoolState =
  | "WARMING_UP" | "ACTIVE_QUALIFIED" | "DEPRIORITIZED"
  | "ARCHIVED" | "TRADE_PROTECTED";

const ACTIVE_POOL_LIMIT = 100;
const EFFECTIVE_QUALIFIED_FLOOR = 40;
const X_EXACT_SHADOW_LIMIT = 10;
const WALLET_MINT_SHADOW_LIMIT = 10;
const V5_WARMUP_LIMIT = 20;
// V8 needs enough pre-band and in-band launches to survive the normal attrition
// from crash, liquidity, age and confirmation gates while the global live pool
// still remains capped at 100.
const V8_LOW_CAP_WARMUP_LIMIT = 30;

const marketQualifiedSql = `
  COALESCE(pair.market_cap, pair.fdv, 0) BETWEEN ${env.minMarketCapUsd} AND ${env.maxBuyMarketCapUsd}
  AND COALESCE(pair.liquidity_usd, 0) >= ${env.minLiquidityUsd}
  AND COALESCE(pair.volume_5m, 0) >= ${env.minVolume5mUsd}
  AND COALESCE(pair.volume_5m, 0) >= COALESCE(pair.liquidity_usd, 0) * ${env.minVolume5mLiquidityRatio}
  AND COALESCE(pair.buys_5m, 0) + COALESCE(pair.sells_5m, 0) >= ${env.min5mTxns}
`;

const v8QualifiedSql = `
  COALESCE(pair.market_cap, pair.fdv, 0) BETWEEN 40000 AND 100000
  AND COALESCE(pair.liquidity_usd, 0) >= COALESCE(pair.market_cap, pair.fdv, 0) * 0.10
  AND COALESCE(pair.volume_5m, 0) >= 500
  AND COALESCE(pair.buys_5m, 0) + COALESCE(pair.sells_5m, 0) >= 8
`;

export const candidatePoolService = {
  async admit(input: {
    tokenAddress: string;
    lane?: CandidatePoolLane;
    source?: string;
    metadata?: Record<string, unknown>;
  }) {
    const lane = input.lane ?? "REGULAR";
    const source = input.source ?? "DEX_DISCOVERY";
    const limits: Partial<Record<CandidatePoolLane, number>> = {
      X_EXACT_SHADOW: X_EXACT_SHADOW_LIMIT,
      WALLET_MINT_SHADOW: WALLET_MINT_SHADOW_LIMIT,
      V5_WARMUP: V5_WARMUP_LIMIT
      ,V8_LOW_CAP_WARMUP: V8_LOW_CAP_WARMUP_LIMIT
    };
    const limit = limits[lane];
    return prisma.$transaction(async (tx) => {
      if (limit !== undefined) {
        // The transaction-scoped advisory lock makes count + admission atomic
        // across the DEX, X, wallet and PumpPortal workers.
        // PostgreSQL returns the pseudo-type `void` here, which Prisma cannot
        // deserialize. Casting retains the blocking lock semantics and gives
        // Prisma a supported scalar result.
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`candidate-pool:${lane}`}))::text AS lock`;
        const existing = await tx.$queryRaw<Array<{ lane:string; state:string }>>`
          SELECT primary_lane lane,state FROM candidate_pool_memberships WHERE token_address=${input.tokenAddress}
        `;
        const alreadyOccupiesLane = existing[0]?.lane === lane &&
          ["WARMING_UP","ACTIVE_QUALIFIED","TRADE_PROTECTED"].includes(existing[0]?.state ?? "");
        if (!alreadyOccupiesLane) {
          const rows = await tx.$queryRaw<Array<{ count:number }>>`
            SELECT count(*)::int count FROM candidate_pool_memberships
            WHERE primary_lane=${lane} AND state IN ('WARMING_UP','ACTIVE_QUALIFIED','TRADE_PROTECTED')
          `;
          if ((rows[0]?.count ?? 0) >= limit) return { admitted:false,reason:"LANE_CAP" } as const;
        }
      }
      await tx.$executeRaw`
      INSERT INTO candidate_pool_memberships(
        token_address,state,primary_lane,source,source_metadata_json,last_admitted_at,updated_at
      ) VALUES (
        ${input.tokenAddress},'WARMING_UP',${lane},${source},${JSON.stringify(input.metadata ?? {})}::jsonb,now(),now()
      ) ON CONFLICT(token_address) DO UPDATE SET
        state=CASE
          WHEN candidate_pool_memberships.state='TRADE_PROTECTED' THEN 'TRADE_PROTECTED'
          WHEN candidate_pool_memberships.state='ACTIVE_QUALIFIED' THEN 'ACTIVE_QUALIFIED'
          WHEN candidate_pool_memberships.state='ARCHIVED'
            AND candidate_pool_memberships.leave_reason='V8_WARMUP_EXPIRED'
            AND EXCLUDED.primary_lane='V8_LOW_CAP_WARMUP' THEN 'ARCHIVED'
          -- A repetitive discovery result must not recycle a token whose
          -- deterioration has already been confirmed back into an active
          -- warm-up slot. Its market history remains available for audit.
          WHEN candidate_pool_memberships.state='DEPRIORITIZED' THEN 'DEPRIORITIZED'
          ELSE 'WARMING_UP'
        END,
        primary_lane=CASE
          WHEN EXCLUDED.primary_lane='V8_LOW_CAP_WARMUP'
            AND candidate_pool_memberships.primary_lane IN ('REGULAR','V5_WARMUP')
          THEN 'V8_LOW_CAP_WARMUP'
          WHEN candidate_pool_memberships.primary_lane='REGULAR' THEN EXCLUDED.primary_lane
          ELSE candidate_pool_memberships.primary_lane
        END,
        source=EXCLUDED.source,
        source_metadata_json=candidate_pool_memberships.source_metadata_json || EXCLUDED.source_metadata_json,
        last_admitted_at=now(),
        archived_at=CASE WHEN candidate_pool_memberships.state='DEPRIORITIZED'
            OR (candidate_pool_memberships.state='ARCHIVED' AND candidate_pool_memberships.leave_reason='V8_WARMUP_EXPIRED')
          THEN candidate_pool_memberships.archived_at ELSE NULL END,
        leave_reason=CASE WHEN candidate_pool_memberships.state='DEPRIORITIZED'
            OR (candidate_pool_memberships.state='ARCHIVED' AND candidate_pool_memberships.leave_reason='V8_WARMUP_EXPIRED')
          THEN candidate_pool_memberships.leave_reason ELSE NULL END,
        updated_at=now()
      `;
      return { admitted:true } as const;
    });
  },

  async composition(): Promise<Record<string, number>> {
    const rows = await prisma.$queryRawUnsafe<Array<Record<string, bigint>>>(`
      WITH pool AS (
        SELECT membership.state,membership.primary_lane,membership.token_address,
          token.created_at AS token_created_at,
          COALESCE(snapshots.count,0) snapshot_count,
          COALESCE(health.deprioritized_until > now(),false) health_deprioritized,
          pair.market_cap,pair.fdv,pair.liquidity_usd,pair.volume_5m,
          pair.buys_5m,pair.sells_5m,pair.pair_created_at
        FROM candidate_pool_memberships membership
        JOIN tokens token ON token.token_address=membership.token_address
        LEFT JOIN LATERAL (
          SELECT candidate_pair.* FROM dex_pairs candidate_pair
          WHERE candidate_pair.token_id=token.id ORDER BY candidate_pair.updated_at DESC LIMIT 1
        ) pair ON true
        LEFT JOIN candidate_discovery_health health ON health.token_address=token.token_address
        LEFT JOIN LATERAL (
          SELECT count(*)::int count FROM candidate_market_snapshots snapshot
          WHERE snapshot.token_address=token.token_address
        ) snapshots ON true
      ) SELECT
        count(*)::bigint history,
        count(*) FILTER (WHERE state IN ('WARMING_UP','ACTIVE_QUALIFIED','TRADE_PROTECTED'))::bigint active,
        count(*) FILTER (WHERE state='ARCHIVED')::bigint archived,
        count(*) FILTER (WHERE state='DEPRIORITIZED' OR health_deprioritized)::bigint deprioritized,
        count(*) FILTER (WHERE state='TRADE_PROTECTED')::bigint "protectedByTrade",
        count(*) FILTER (WHERE token_created_at >= now()-interval '6 hours' AND state IN ('WARMING_UP','ACTIVE_QUALIFIED','TRADE_PROTECTED'))::bigint "freshUnder6h",
        count(*) FILTER (WHERE snapshot_count < 4 AND state='WARMING_UP')::bigint "warmingUp",
        count(*) FILTER (WHERE snapshot_count >= 4 AND state IN ('WARMING_UP','ACTIVE_QUALIFIED','TRADE_PROTECTED'))::bigint "fourSnapshotReady",
        count(*) FILTER (WHERE
          ((primary_lane='V8_LOW_CAP_WARMUP' AND ${v8QualifiedSql})
            OR (primary_lane<>'V8_LOW_CAP_WARMUP' AND ${marketQualifiedSql}))
        )::bigint qualified,
        count(*) FILTER (WHERE
          ((primary_lane='V8_LOW_CAP_WARMUP' AND ${v8QualifiedSql})
            OR (primary_lane<>'V8_LOW_CAP_WARMUP' AND ${marketQualifiedSql}))
          AND state IN ('ACTIVE_QUALIFIED','TRADE_PROTECTED') AND NOT health_deprioritized
        )::bigint "effectiveQualified",
        count(*) FILTER (WHERE primary_lane='V5_WARMUP' AND state IN ('WARMING_UP','ACTIVE_QUALIFIED','TRADE_PROTECTED'))::bigint "v5Prospects",
        count(*) FILTER (WHERE primary_lane='V8_LOW_CAP_WARMUP' AND state IN ('WARMING_UP','ACTIVE_QUALIFIED','TRADE_PROTECTED'))::bigint "v8LowCapProspects",
        count(*) FILTER (WHERE primary_lane='X_EXACT_SHADOW' AND state IN ('WARMING_UP','ACTIVE_QUALIFIED','TRADE_PROTECTED'))::bigint "xExactShadow",
        count(*) FILTER (WHERE primary_lane='WALLET_MINT_SHADOW' AND state IN ('WARMING_UP','ACTIVE_QUALIFIED','TRADE_PROTECTED'))::bigint "walletMintShadow",
        count(*) FILTER (WHERE token_created_at < now()-interval '6 hours' AND token_created_at >= now()-interval '24 hours' AND state IN ('WARMING_UP','ACTIVE_QUALIFIED','TRADE_PROTECTED'))::bigint "active6To24h",
        count(*) FILTER (WHERE token_created_at < now()-interval '24 hours' AND state IN ('WARMING_UP','ACTIVE_QUALIFIED','TRADE_PROTECTED'))::bigint "olderThan24h",
        count(*) FILTER (WHERE primary_lane='X_EXACT_SHADOW')::bigint "narrativeQualified"
      FROM pool pair
    `);
    const row = rows[0] ?? {};
    const composition = Object.fromEntries(Object.entries(row).map(([key,value]) => [key,Number(value ?? 0)])) as Record<string, number>;
    return {
      ...composition,
      storedHistory: composition.history,
      livePool: composition.active,
      currentlyTradeReady: composition.effectiveQualified
    };
  },

  async prune(options: { narrativePoolLimit?: number } = {}) {
    const before = await this.composition();
    // Open positions always remain observable, regardless of market quality.
    await prisma.$executeRaw`
      UPDATE candidate_pool_memberships membership SET state='TRADE_PROTECTED',leave_reason=NULL,archived_at=NULL,updated_at=now()
      WHERE EXISTS(SELECT 1 FROM paper_positions position WHERE position.token_address=membership.token_address AND position.status IN ('OPEN','PARTIALLY_CLOSED'))
        OR EXISTS(SELECT 1 FROM paper_orders paper_order WHERE paper_order.token_address=membership.token_address
          AND paper_order.status='PENDING_EXECUTION' AND paper_order.created_at >= now()-interval '10 minutes')
    `;
    // Protection is a live relationship, not a permanent badge. Once every
    // associated position and recent pending execution order has ended, put
    // the token back into the state justified by its current evidence.
    const releasedProtection = await prisma.$executeRawUnsafe<number>(`
      WITH releasable AS (
        SELECT membership.token_address,membership.last_admitted_at,
          COALESCE(snapshot_count.count,0) AS snapshot_count,
          COALESCE(health.deprioritized_until > now(),false) AS health_deprioritized,
          (${marketQualifiedSql}) AS market_qualified
        FROM candidate_pool_memberships membership
        JOIN tokens token ON token.token_address=membership.token_address
        LEFT JOIN LATERAL (
          SELECT candidate_pair.* FROM dex_pairs candidate_pair
          WHERE candidate_pair.token_id=token.id ORDER BY candidate_pair.updated_at DESC LIMIT 1
        ) pair ON true
        LEFT JOIN candidate_discovery_health health ON health.token_address=membership.token_address
        LEFT JOIN LATERAL (
          SELECT count(*)::int count FROM candidate_market_snapshots snapshot
          WHERE snapshot.token_address=membership.token_address
        ) snapshot_count ON true
        WHERE membership.state='TRADE_PROTECTED'
          AND NOT EXISTS(SELECT 1 FROM paper_positions position
            WHERE position.token_address=membership.token_address AND position.status IN ('OPEN','PARTIALLY_CLOSED'))
          AND NOT EXISTS(SELECT 1 FROM paper_orders paper_order
            WHERE paper_order.token_address=membership.token_address
              AND paper_order.status='PENDING_EXECUTION' AND paper_order.created_at >= now()-interval '10 minutes')
      )
      UPDATE candidate_pool_memberships membership SET
        state=CASE
          WHEN releasable.health_deprioritized AND releasable.snapshot_count >= 4 THEN 'DEPRIORITIZED'
          WHEN releasable.market_qualified AND releasable.snapshot_count >= 4 THEN 'ACTIVE_QUALIFIED'
          WHEN releasable.last_admitted_at >= now()-interval '24 hours' THEN 'WARMING_UP'
          ELSE 'ARCHIVED'
        END,
        leave_reason=CASE
          WHEN releasable.health_deprioritized AND releasable.snapshot_count >= 4 THEN 'REPEATED_MARKET_DETERIORATION'
          WHEN NOT releasable.market_qualified AND releasable.last_admitted_at < now()-interval '24 hours' THEN 'STALE_AFTER_TRADE_PROTECTION'
          ELSE NULL
        END,
        archived_at=CASE
          WHEN (releasable.health_deprioritized AND releasable.snapshot_count >= 4)
            OR (NOT releasable.market_qualified AND releasable.last_admitted_at < now()-interval '24 hours')
          THEN now() ELSE NULL
        END,
        snapshot_ready_at=CASE WHEN releasable.snapshot_count >= 4
          THEN COALESCE(membership.snapshot_ready_at,now()) ELSE membership.snapshot_ready_at END,
        updated_at=now()
      FROM releasable WHERE membership.token_address=releasable.token_address
    `);
    // Membership is continuously truthful: an ACTIVE_QUALIFIED token that no
    // longer satisfies its lane cannot retain a trade-ready label. Moving a
    // coin between discovery lanes never changes a strategy's entry filters.
    const revalidated = await prisma.$executeRawUnsafe<number>(`
      WITH current_state AS (
        SELECT membership.token_address,membership.primary_lane,membership.last_admitted_at,
          COALESCE(snapshots.count,0) snapshot_count,
          (${marketQualifiedSql}) regular_qualified,
          (${v8QualifiedSql}) v8_qualified
        FROM candidate_pool_memberships membership
        JOIN tokens token ON token.token_address=membership.token_address
        LEFT JOIN LATERAL (
          SELECT candidate_pair.* FROM dex_pairs candidate_pair
          WHERE candidate_pair.token_id=token.id ORDER BY candidate_pair.updated_at DESC LIMIT 1
        ) pair ON true
        LEFT JOIN LATERAL (
          SELECT count(*)::int count FROM candidate_market_snapshots snapshot
          WHERE snapshot.token_address=membership.token_address
        ) snapshots ON true
        WHERE membership.state='ACTIVE_QUALIFIED'
      )
      UPDATE candidate_pool_memberships membership SET
        primary_lane=CASE
          WHEN current_state.primary_lane='V8_LOW_CAP_WARMUP' AND NOT current_state.v8_qualified
            AND current_state.regular_qualified THEN 'V5_WARMUP'
          WHEN current_state.primary_lane IN ('REGULAR','V5_WARMUP') AND NOT current_state.regular_qualified
            AND current_state.v8_qualified THEN 'V8_LOW_CAP_WARMUP'
          ELSE current_state.primary_lane
        END,
        state=CASE
          WHEN current_state.primary_lane='V8_LOW_CAP_WARMUP'
            AND NOT current_state.v8_qualified AND current_state.regular_qualified THEN 'ACTIVE_QUALIFIED'
          WHEN current_state.primary_lane IN ('REGULAR','V5_WARMUP')
            AND NOT current_state.regular_qualified AND current_state.v8_qualified THEN 'ACTIVE_QUALIFIED'
          WHEN current_state.primary_lane='V8_LOW_CAP_WARMUP' AND NOT current_state.v8_qualified THEN 'WARMING_UP'
          WHEN current_state.primary_lane IN ('REGULAR','V5_WARMUP') AND NOT current_state.regular_qualified THEN 'WARMING_UP'
          WHEN current_state.primary_lane IN ('X_EXACT_SHADOW','WALLET_MINT_SHADOW')
            AND NOT current_state.regular_qualified THEN 'WARMING_UP'
          ELSE membership.state
        END,
        leave_reason=NULL,archived_at=NULL,updated_at=now()
      FROM current_state
      WHERE membership.token_address=current_state.token_address
        AND ((current_state.primary_lane='V8_LOW_CAP_WARMUP' AND NOT current_state.v8_qualified)
          OR (current_state.primary_lane<>'V8_LOW_CAP_WARMUP' AND NOT current_state.regular_qualified))
    `);
    // Retire obviously inactive microcaps after a fair observation window.
    // Their snapshots and token history remain intact for audit and learning.
    const inactiveMicrocaps = await prisma.$executeRawUnsafe<number>(`
      WITH inactive AS (
        SELECT membership.token_address
        FROM candidate_pool_memberships membership
        JOIN tokens token ON token.token_address=membership.token_address
        LEFT JOIN LATERAL (
          SELECT candidate_pair.* FROM dex_pairs candidate_pair
          WHERE candidate_pair.token_id=token.id ORDER BY candidate_pair.updated_at DESC LIMIT 1
        ) pair ON true
        WHERE membership.state='WARMING_UP'
          AND membership.activated_at<=now()-interval '20 minutes'
          AND COALESCE(pair.market_cap,pair.fdv,0)<5000
          AND COALESCE(pair.volume_5m,0)=0
          AND COALESCE(pair.buys_5m,0)+COALESCE(pair.sells_5m,0)<=1
      )
      UPDATE candidate_pool_memberships membership SET
        state='DEPRIORITIZED',leave_reason='INACTIVE_MICROCAP',archived_at=now(),updated_at=now()
      FROM inactive WHERE membership.token_address=inactive.token_address
    `);
    // A candidate that cannot gather four snapshots must not become immortal.
    // After the fair 20-minute warm-up, inactive sub-$15k coins have no
    // credible path into V8's $40k band and release their lane slot.
    const hopelessV8Warmups = await prisma.$executeRawUnsafe<number>(`
      WITH hopeless AS (
        SELECT membership.token_address
        FROM candidate_pool_memberships membership
        JOIN tokens token ON token.token_address=membership.token_address
        LEFT JOIN LATERAL (SELECT candidate_pair.* FROM dex_pairs candidate_pair
          WHERE candidate_pair.token_id=token.id ORDER BY candidate_pair.updated_at DESC LIMIT 1) pair ON true
        WHERE membership.primary_lane='V8_LOW_CAP_WARMUP' AND membership.state='WARMING_UP'
          AND membership.activated_at<=now()-interval '20 minutes'
          AND COALESCE(pair.market_cap,pair.fdv,0)<15000
          AND COALESCE(pair.volume_5m,0)<250
          AND COALESCE(pair.buys_5m,0)+COALESCE(pair.sells_5m,0)<5
      ) UPDATE candidate_pool_memberships membership SET state='DEPRIORITIZED',
        leave_reason='V8_NO_CREDIBLE_GROWTH',archived_at=now(),updated_at=now()
      FROM hopeless WHERE membership.token_address=hopeless.token_address
    `);
    // V8 is an early-launch lane. Regardless of repeated rediscovery, an
    // unprotected warming pair older than the normal 12-hour trading window
    // cannot continue consuming live capacity.
    const expiredV8Warmups = await prisma.$executeRawUnsafe<number>(`
      WITH expired AS (
        SELECT membership.token_address
        FROM candidate_pool_memberships membership
        JOIN tokens token ON token.token_address=membership.token_address
        LEFT JOIN LATERAL (SELECT candidate_pair.* FROM dex_pairs candidate_pair
          WHERE candidate_pair.token_id=token.id ORDER BY candidate_pair.updated_at DESC LIMIT 1) pair ON true
        WHERE membership.primary_lane='V8_LOW_CAP_WARMUP' AND membership.state='WARMING_UP'
          AND pair.pair_created_at<now()-interval '12 hours'
      ) UPDATE candidate_pool_memberships membership SET state='ARCHIVED',
        leave_reason='V8_WARMUP_EXPIRED',archived_at=now(),updated_at=now()
      FROM expired WHERE membership.token_address=expired.token_address
    `);
    // Once four observations confirm repeated deterioration, remove the coin
    // from active strategy slots while preserving token, pair and snapshots.
    const deprioritized = await prisma.$executeRaw`
      UPDATE candidate_pool_memberships membership SET state='DEPRIORITIZED',leave_reason='REPEATED_MARKET_DETERIORATION',archived_at=now(),updated_at=now()
      FROM candidate_discovery_health health
      WHERE health.token_address=membership.token_address
        AND health.deprioritized_until > now()
        AND membership.state IN ('WARMING_UP','ACTIVE_QUALIFIED')
        AND membership.activated_at <= now()-interval '20 minutes'
        AND (SELECT count(*) FROM candidate_market_snapshots snapshot WHERE snapshot.token_address=membership.token_address) >= 4
    `;
    // V8 slots are scarce. After the 20-minute/four-snapshot observation
    // period, release candidates that are no longer plausible early-cap
    // setups. History and snapshots remain untouched.
    const v8Rotated = await prisma.$executeRaw`
      UPDATE candidate_pool_memberships membership SET state='DEPRIORITIZED',
        leave_reason=CASE
          WHEN COALESCE(pair.market_cap,pair.fdv,0)<15000 THEN 'V8_BELOW_APPROACH_RANGE'
          WHEN COALESCE(pair.market_cap,pair.fdv,0)>100000 THEN 'V8_ABOVE_RANGE'
          WHEN COALESCE(pair.liquidity_usd,0)<COALESCE(pair.market_cap,pair.fdv,0)*0.10 THEN 'V8_LIQUIDITY_DETERIORATION'
          WHEN COALESCE(pair.volume_5m,0)<250 AND COALESCE(pair.buys_5m,0)+COALESCE(pair.sells_5m,0)<5 THEN 'V8_INACTIVE'
          ELSE 'V8_DISTRIBUTION'
        END,
        archived_at=now(),updated_at=now()
      FROM tokens token
      JOIN LATERAL (SELECT candidate_pair.* FROM dex_pairs candidate_pair
        WHERE candidate_pair.token_id=token.id ORDER BY candidate_pair.updated_at DESC LIMIT 1) pair ON true
      WHERE membership.token_address=token.token_address
        AND membership.primary_lane='V8_LOW_CAP_WARMUP'
        AND membership.state IN ('WARMING_UP','ACTIVE_QUALIFIED')
        AND membership.activated_at<=now()-interval '20 minutes'
        AND (SELECT count(*) FROM candidate_market_snapshots snapshot WHERE snapshot.token_address=membership.token_address)>=4
        AND (COALESCE(pair.market_cap,pair.fdv,0)<15000
          OR COALESCE(pair.market_cap,pair.fdv,0)>100000
          OR COALESCE(pair.liquidity_usd,0)<COALESCE(pair.market_cap,pair.fdv,0)*0.10
          OR (COALESCE(pair.volume_5m,0)<250 AND COALESCE(pair.buys_5m,0)+COALESCE(pair.sells_5m,0)<5)
          OR (COALESCE(pair.sells_5m,0)>=10 AND COALESCE(pair.sells_5m,0)>COALESCE(pair.buys_5m,0)*1.5))
    `;
    const qualified = await prisma.$executeRawUnsafe<number>(`
      UPDATE candidate_pool_memberships membership SET state='ACTIVE_QUALIFIED',snapshot_ready_at=COALESCE(snapshot_ready_at,now()),leave_reason=NULL,archived_at=NULL,updated_at=now()
      FROM tokens token
      JOIN LATERAL (SELECT candidate_pair.* FROM dex_pairs candidate_pair WHERE candidate_pair.token_id=token.id ORDER BY candidate_pair.updated_at DESC LIMIT 1) pair ON true
      WHERE membership.token_address=token.token_address
        AND membership.state='WARMING_UP'
        AND (SELECT count(*) FROM candidate_market_snapshots snapshot WHERE snapshot.token_address=membership.token_address) >= 4
        AND (
          (membership.primary_lane='V8_LOW_CAP_WARMUP' AND ${v8QualifiedSql})
          OR (membership.primary_lane<>'V8_LOW_CAP_WARMUP' AND ${marketQualifiedSql})
        )
    `);
    const archived = await prisma.$executeRaw`
      UPDATE candidate_pool_memberships SET state='ARCHIVED',leave_reason='STALE_OR_INACTIVE',archived_at=now(),updated_at=now()
      WHERE state IN ('WARMING_UP','ACTIVE_QUALIFIED')
        AND last_admitted_at < now()-interval '24 hours'
        AND token_address NOT IN (SELECT token_address FROM paper_positions WHERE status IN ('OPEN','PARTIALLY_CLOSED'))
    `;
    // A hard 100-active ceiling archives the weakest/oldest memberships only;
    // no market history is deleted.
    const overflow = await prisma.$executeRaw`
      WITH ranked AS (
        SELECT membership.token_address,row_number() OVER(ORDER BY
          CASE membership.state WHEN 'TRADE_PROTECTED' THEN 0 WHEN 'WARMING_UP' THEN 1 ELSE 2 END,
          membership.last_admitted_at DESC
        ) rank
        FROM candidate_pool_memberships membership
        WHERE membership.state IN ('WARMING_UP','ACTIVE_QUALIFIED','TRADE_PROTECTED')
      ) UPDATE candidate_pool_memberships membership
        SET state='ARCHIVED',leave_reason='ACTIVE_POOL_OVERFLOW',archived_at=now(),updated_at=now()
      FROM ranked WHERE membership.token_address=ranked.token_address AND ranked.rank>${ACTIVE_POOL_LIMIT}
        AND membership.state<>'TRADE_PROTECTED'
    `;
    const v8LaneOverflow = await prisma.$executeRaw`
      WITH ranked AS (
        SELECT membership.token_address,row_number() OVER(ORDER BY
          CASE membership.state WHEN 'TRADE_PROTECTED' THEN 0 WHEN 'ACTIVE_QUALIFIED' THEN 1 ELSE 2 END,
          membership.last_admitted_at DESC) rank
        FROM candidate_pool_memberships membership
        WHERE membership.primary_lane='V8_LOW_CAP_WARMUP'
          AND membership.state IN ('WARMING_UP','ACTIVE_QUALIFIED','TRADE_PROTECTED')
      ) UPDATE candidate_pool_memberships membership SET state='ARCHIVED',
        leave_reason='V8_LANE_OVERFLOW',archived_at=now(),updated_at=now()
      FROM ranked WHERE membership.token_address=ranked.token_address
        AND ranked.rank>${V8_LOW_CAP_WARMUP_LIMIT} AND membership.state<>'TRADE_PROTECTED'
    `;
    const after = await this.composition();
    return { releasedProtection, revalidated, inactiveMicrocaps, hopelessV8Warmups, expiredV8Warmups, deprioritized, v8Rotated, qualified, archived, overflow, v8LaneOverflow, activePoolLimit: ACTIVE_POOL_LIMIT,
      effectiveQualifiedFloor: EFFECTIVE_QUALIFIED_FLOOR, narrativePoolLimit: options.narrativePoolLimit ?? X_EXACT_SHADOW_LIMIT,
      v5ProspectPoolLimit: V5_WARMUP_LIMIT, freshPoolLimit: 40, active6To24hPoolLimit: 30, warmupMinutes: 20,
      before, after };
  },

  async dashboard() {
    const [composition, lanes, sources, funnel, exits, matches, v8Rows, pumpPortal] = await Promise.all([
      this.composition(),
      prisma.$queryRaw<Array<{ lane:string; state:string; count:number }>>`
        SELECT primary_lane lane,state,count(*)::int count FROM candidate_pool_memberships GROUP BY primary_lane,state ORDER BY primary_lane,state
      `,
      prisma.$queryRaw<Array<Record<string,unknown>>>`
        SELECT source.source,count(*)::int discovered,
          count(*) FILTER(WHERE source.was_ever_qualified)::int "uniqueQualified",
          sum(source.observation_count)::int observations,
          health.consecutive_unproductive_cycles AS "unproductiveCycles",health.cooldown_until AS "cooldownUntil"
        FROM candidate_discovery_sources source LEFT JOIN candidate_discovery_source_health health ON health.source=source.source
        WHERE source.last_discovered_at >= now()-interval '7 days'
        GROUP BY source.source,health.consecutive_unproductive_cycles,health.cooldown_until ORDER BY "uniqueQualified" DESC,discovered DESC LIMIT 40
      `,
      prisma.$queryRaw<Array<Record<string,unknown>>>`SELECT * FROM candidate_discovery_funnel_runs ORDER BY created_at DESC LIMIT 12`,
      prisma.$queryRaw<Array<{ reason:string; count:number }>>`
        SELECT COALESCE(leave_reason,'NONE') reason,count(*)::int count FROM candidate_pool_memberships
        WHERE state IN ('DEPRIORITIZED','ARCHIVED') GROUP BY leave_reason ORDER BY count DESC
      `,
      prisma.$queryRaw<Array<Record<string,unknown>>>`
        SELECT
          (SELECT COALESCE(sum(exact_calls),0) FROM x_exact_account_scans WHERE started_at>=now()-interval '7 days')::int AS "xDetected",
          (SELECT COALESCE(sum(dex_matched),0) FROM x_exact_account_scans WHERE started_at>=now()-interval '7 days')::int AS "xDexMatched",
          (SELECT count(*) FROM wallet_edge_calls WHERE detected_at>=now()-interval '7 days')::int AS "walletDetected",
          (SELECT count(*) FROM wallet_edge_calls WHERE detected_at>=now()-interval '7 days' AND pair_address IS NOT NULL)::int AS "walletDexMatched"
      `,
      prisma.$queryRaw<Array<Record<string,unknown>>>`
        WITH latest AS (
          SELECT DISTINCT ON (token.token_address) token.token_address,membership.state,
            membership.primary_lane,pair.market_cap,pair.fdv,pair.liquidity_usd,
            pair.volume_5m,pair.buys_5m,pair.sells_5m,pair.pair_created_at,
            (SELECT count(*) FROM candidate_market_snapshots snapshot
              WHERE lower(snapshot.token_address)=lower(token.token_address)) snapshots
          FROM candidate_pool_memberships membership
          JOIN tokens token ON token.token_address=membership.token_address
          JOIN dex_pairs pair ON pair.token_id=token.id
          WHERE membership.state IN ('WARMING_UP','ACTIVE_QUALIFIED','TRADE_PROTECTED')
          ORDER BY token.token_address,pair.updated_at DESC
        ) SELECT
          count(*) FILTER(WHERE COALESCE(market_cap,fdv,0) BETWEEN 40000 AND 100000)::int AS "marketCapBand",
          count(*) FILTER(WHERE COALESCE(market_cap,fdv,0) BETWEEN 40000 AND 100000
            AND liquidity_usd>=COALESCE(market_cap,fdv,0)*0.10)::int AS "liquidityRatioPassed",
          count(*) FILTER(WHERE COALESCE(market_cap,fdv,0) BETWEEN 40000 AND 100000
            AND liquidity_usd>=COALESCE(market_cap,fdv,0)*0.10
            AND pair_created_at BETWEEN now()-interval '12 hours' AND now()-interval '15 minutes')::int AS "ageEligible",
          count(*) FILTER(WHERE COALESCE(market_cap,fdv,0) BETWEEN 40000 AND 100000
            AND liquidity_usd>=COALESCE(market_cap,fdv,0)*0.10
            AND pair_created_at BETWEEN now()-interval '3 hours' AND now()-interval '15 minutes')::int AS "preferredAge",
          count(*) FILTER(WHERE COALESCE(market_cap,fdv,0) BETWEEN 40000 AND 100000
            AND liquidity_usd>=COALESCE(market_cap,fdv,0)*0.10 AND snapshots>=4
            AND pair_created_at BETWEEN now()-interval '12 hours' AND now()-interval '15 minutes')::int AS "fourSnapshotReady",
          count(*) FILTER(WHERE primary_lane='V8_LOW_CAP_WARMUP')::int AS "dedicatedLane"
        FROM latest
      `,
      prisma.$queryRaw<Array<Record<string,unknown>>>`
        WITH event_outcomes AS (
          SELECT event.event_type,
            COALESCE(counter.received_count,count(*))::int received,
            COALESCE(counter.sampled_count,count(*))::int sampled,
            count(DISTINCT event.mint_address)::int "uniqueMints",
            count(*) FILTER(WHERE event.dex_matched_at IS NOT NULL)::int "dexMatched",
            count(*) FILTER(WHERE event.approaching_band_at IS NOT NULL)::int "approachingBand",
            count(*) FILTER(WHERE event.entered_v8_band_at IS NOT NULL)::int "enteredV8Band",
            count(*) FILTER(WHERE event.four_snapshot_ready_at IS NOT NULL)::int "fourSnapshots",
            count(*) FILTER(WHERE event.v8_approved_at IS NOT NULL)::int approved,
            count(*) FILTER(WHERE event.traded_at IS NOT NULL)::int traded,
            count(*) FILTER(WHERE event.closed_profitable_at IS NOT NULL)::int profitable
          FROM pumpportal_discovery_events event LEFT JOIN pumpportal_discovery_source_counters counter
            ON counter.event_type=event.event_type
          GROUP BY event.event_type,counter.received_count,counter.sampled_count
        ), position_outcomes AS (
          SELECT event.event_type,count(position.id)::int "closedTrades",
            COALESCE(sum(position.realized_pnl_usd),0)::float8 "netPnlUsd",
            count(*) FILTER(WHERE position.realized_return_pct<=-30)::int "severeLosses",
            count(*) FILTER(WHERE position.exit_reason ILIKE '%LIQUIDITY%')::int "liquidityCollapses",
            COALESCE(avg(position.max_drawdown_percent),0)::float8 "averageMaxDrawdown",
            COALESCE(avg(EXTRACT(epoch FROM (position.opened_at-event.first_seen_at))/60),0)::float8 "averageMinutesDiscoveryToEntry",
            COALESCE(avg(position.max_gain_percent-COALESCE(position.realized_return_pct,0)),0)::float8 "averageMissedGain"
          FROM pumpportal_discovery_events event JOIN paper_positions position
            ON lower(position.token_address)=lower(event.mint_address) AND position.strategy_lane='V8'
          WHERE position.status='CLOSED' GROUP BY event.event_type
        ) SELECT event_outcomes.*,COALESCE(position_outcomes."closedTrades",0)::int "closedTrades",
          COALESCE(position_outcomes."netPnlUsd",0)::float8 "netPnlUsd",
          COALESCE(position_outcomes."severeLosses",0)::int "severeLosses",
          COALESCE(position_outcomes."liquidityCollapses",0)::int "liquidityCollapses",
          COALESCE(position_outcomes."averageMaxDrawdown",0)::float8 "averageMaxDrawdown",
          COALESCE(position_outcomes."averageMinutesDiscoveryToEntry",0)::float8 "averageMinutesDiscoveryToEntry",
          COALESCE(position_outcomes."averageMissedGain",0)::float8 "averageMissedGain"
        FROM event_outcomes LEFT JOIN position_outcomes USING(event_type) ORDER BY event_type
      `
    ]);
    return { generatedAt:new Date().toISOString(), targets:{ activeLimit:100,effectiveQualifiedFloor:40,freshTarget:40,xLaneCap:10,walletLaneCap:10,v5WarmupCap:20,v8WarmupCap:30 },composition,lanes,sources,funnel,exits,matches:matches[0] ?? {},v8:v8Rows[0] ?? {},pumpPortal };
  }
};
