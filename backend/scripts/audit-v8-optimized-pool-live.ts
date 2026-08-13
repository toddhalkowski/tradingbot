import { prisma } from "../src/db/client.js";
import { candidatePoolService } from "../src/services/candidatePoolService.js";

const schema = "v8-optimized-organic-expansion-v5";
const [pool, v8, members, pump, workers, recentDiscovery] = await Promise.all([
  candidatePoolService.composition(),
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT count(*)::int evaluated,count(*) FILTER(WHERE decision_status='WOULD_BUY')::int accepted,
      count(*) FILTER(WHERE execution_status IN ('EXECUTED','FILLED'))::int filled,
      count(*) FILTER(WHERE execution_status='FAILED')::int failed,
      count(DISTINCT token_address)::int "uniqueTokens",max(created_at) "lastEvaluatedAt"
    FROM v8_paper_decisions WHERE decision_schema_version=${schema}`,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    WITH latest_pair AS (
      SELECT DISTINCT ON(t.token_address) t.token_address,t.symbol,m.state,m.primary_lane,m.source,
        COALESCE(p.market_cap,p.fdv)::float8 "marketCap",p.liquidity_usd::float8 liquidity,
        p.volume_5m::float8 "volume5m",(p.buys_5m+p.sells_5m)::int txns,
        p.updated_at "pairUpdatedAt",p.pair_created_at "pairCreatedAt"
      FROM candidate_pool_memberships m JOIN tokens t ON lower(t.token_address)=lower(m.token_address)
      JOIN dex_pairs p ON p.token_id=t.id
      WHERE m.primary_lane='V8_LOW_CAP_WARMUP' AND m.state IN ('WARMING_UP','ACTIVE_QUALIFIED','TRADE_PROTECTED')
      ORDER BY t.token_address,p.updated_at DESC
    ), snapshots AS (
      SELECT token_address,count(*)::int snapshots,max(observed_at) "lastSnapshotAt"
      FROM candidate_market_snapshots GROUP BY token_address
    )
    SELECT pair.*,COALESCE(snapshot.snapshots,0) snapshots,snapshot."lastSnapshotAt",
      CASE WHEN pair."marketCap" BETWEEN 40000 AND 100000
        AND pair.liquidity>=pair."marketCap"*.10 AND pair."volume5m">0 AND pair.txns>0 THEN true ELSE false END "inV8BasicBand",
      CASE WHEN COALESCE(snapshot.snapshots,0)>=4 THEN true ELSE false END "fourSnapshotReady"
    FROM latest_pair pair LEFT JOIN snapshots snapshot ON lower(snapshot.token_address)=lower(pair.token_address)
    ORDER BY "inV8BasicBand" DESC,"fourSnapshotReady" DESC,"volume5m" DESC`,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT event_type "eventType",count(*)::int received,
      count(*) FILTER(WHERE dex_matched_at IS NOT NULL)::int "dexMatched",
      count(*) FILTER(WHERE approaching_band_at IS NOT NULL)::int approaching,
      count(*) FILTER(WHERE entered_v8_band_at IS NOT NULL)::int "enteredBand",
      count(*) FILTER(WHERE four_snapshot_ready_at IS NOT NULL)::int "fourSnapshots",
      max(last_seen_at) "lastReceivedAt"
    FROM pumpportal_discovery_events WHERE last_seen_at>=now()-interval '24 hours' GROUP BY event_type`,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT worker_name "workerName",status,last_heartbeat_at "lastHeartbeatAt",consecutive_failures failures
    FROM worker_heartbeats WHERE worker_name IN ('token-discovery','pumpportal-discovery','buy-strategy','pair-snapshot')`,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT created_at "createdAt",recovery_mode "recoveryMode",discovered,selected_for_enrichment "selected",
      enriched,activity_passed "activityPassed",stored,genuinely_new "genuinelyNew",lane_counts_json "lanes"
    FROM candidate_discovery_funnel_runs ORDER BY created_at DESC LIMIT 5`
]);

const failures = await prisma.$queryRaw<Array<{ reason: string; count: number }>>`
  SELECT reason,count(*)::int count FROM (
    SELECT jsonb_array_elements_text(COALESCE(evaluation_json#>'{evaluation,failed}','[]'::jsonb)) reason
    FROM v8_paper_decisions WHERE decision_schema_version=${schema} AND created_at>=now()-interval '2 hours'
  ) f GROUP BY reason ORDER BY count DESC`;
console.log(JSON.stringify({ at:new Date(),pool,v8:v8[0],members,pump,workers,recentDiscovery,failures },
  (_key,value)=>typeof value==="bigint"?Number(value):value,2));
await prisma.$disconnect();
