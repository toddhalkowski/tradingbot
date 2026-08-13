import { env } from "../config/env.js";
import { prisma } from "../db/client.js";
import { pairRepository } from "../db/repositories/pairRepository.js";
import { tokenRepository } from "../db/repositories/tokenRepository.js";
import { dexScreenerClient } from "../integrations/dexScreener/dexScreenerClient.js";
import { pumpPortalWebSocket } from "../integrations/pumpPortal/pumpPortalWebSocket.js";
import type { PumpPortalDiscoveryEvent } from "../integrations/pumpPortal/pumpPortalTypes.js";
import { candidatePoolService } from "../services/candidatePoolService.js";
import { runtimeSafetyService } from "../services/runtimeSafetyService.js";
import { logger } from "../utils/logger.js";
import { candidateDiscoveryHealthService } from "../services/candidateDiscoveryHealthService.js";

let started = false;
let processing = false;
let newTokenWindowStartedAt = 0;
let sampledNewTokensInWindow = 0;
let receivedNewTokens = 0;
let receivedMigrations = 0;
let unflushedNewTokens = 0;
let unflushedMigrations = 0;
let unflushedSampledNewTokens = 0;
const NEW_TOKEN_SAMPLES_PER_MINUTE = 4;

function numeric(payload:Record<string,unknown>,keys:string[]) {
  for (const key of keys) {
    const value=Number(payload[key]);
    if (Number.isFinite(value) && value>=0) return value;
  }
  return null;
}

export function pumpPortalEventQuality(event:PumpPortalDiscoveryEvent) {
  const marketCapSol=numeric(event.payload,["marketCapSol","marketCapSOL","marketCap"]);
  const initialBuySol=numeric(event.payload,["initialBuy","solAmount","initialBuySol"]);
  const bondingProgress=numeric(event.payload,["bondingCurveProgress","progress","completion"]);
  const creator=[event.payload.traderPublicKey,event.payload.creator,event.payload.user]
    .find((value)=>typeof value==="string") as string|undefined;
  const credibleActivity=(initialBuySol??0)>=0.25 || (bondingProgress??0)>=60 || (marketCapSol??0)>=20;
  return {marketCapSol,initialBuySol,bondingProgress,creator:creator??null,credibleActivity};
}

export function isPumpPortalV8Warmup(input: {
  marketCap: number;
  liquidity: number;
  volume5m: number;
  transactions5m: number;
  ageMinutes: number | null;
}) {
  return input.ageMinutes !== null && input.ageMinutes >= 15 && input.ageMinutes <= 720 &&
    input.marketCap >= 15_000 && input.marketCap <= 100_000 &&
    input.liquidity >= Math.max(5_000, input.marketCap * 0.10) &&
    input.volume5m >= 250 && input.transactions5m >= 5;
}

function shouldSampleNewToken() {
  const now = Date.now();
  if (now - newTokenWindowStartedAt >= 60_000) {
    newTokenWindowStartedAt = now;
    sampledNewTokensInWindow = 0;
  }
  if (sampledNewTokensInWindow >= NEW_TOKEN_SAMPLES_PER_MINUTE) return false;
  sampledNewTokensInWindow += 1;
  return true;
}

async function persistEvent(event: PumpPortalDiscoveryEvent) {
  const quality=pumpPortalEventQuality(event);
  if (event.eventType === "MIGRATION") { receivedMigrations += 1; unflushedMigrations += 1; }
  else {
    receivedNewTokens += 1;
    unflushedNewTokens += 1;
    if (!env.pumpPortalSubscribeNewTokens || !shouldSampleNewToken()) return;
    unflushedSampledNewTokens += 1;
  }
  // New creations are initially delayed; a migration instantly promotes the
  // exact mint to the high-priority queue. This avoids repeatedly checking
  // thousands of coins that never approach graduation.
  const firstDue=event.eventType==="MIGRATION" ? event.receivedAt
    : new Date(event.receivedAt.getTime()+(quality.credibleActivity?2:10)*60_000);
  await prisma.$executeRaw`
    INSERT INTO pumpportal_discovery_events(
      mint_address,event_type,signature,first_seen_at,last_seen_at,next_enrichment_at,payload_json
    ) VALUES (
      ${event.mintAddress},${event.eventType},${event.signature},${event.receivedAt},${event.receivedAt},${firstDue},${JSON.stringify(event.payload)}::jsonb
    ) ON CONFLICT(mint_address) DO UPDATE SET
      event_type=CASE WHEN EXCLUDED.event_type='MIGRATION' THEN 'MIGRATION' ELSE pumpportal_discovery_events.event_type END,
      status=CASE WHEN EXCLUDED.event_type='MIGRATION' AND pumpportal_discovery_events.status<>'ADMITTED' THEN 'PENDING' ELSE pumpportal_discovery_events.status END,
      signature=COALESCE(EXCLUDED.signature,pumpportal_discovery_events.signature),
      last_seen_at=EXCLUDED.last_seen_at,
      next_enrichment_at=CASE WHEN EXCLUDED.event_type='MIGRATION' THEN now() ELSE pumpportal_discovery_events.next_enrichment_at END,
      payload_json=pumpportal_discovery_events.payload_json || EXCLUDED.payload_json,
      creator_address=COALESCE(${quality.creator},pumpportal_discovery_events.creator_address),
      event_quality_json=pumpportal_discovery_events.event_quality_json || ${JSON.stringify(quality)}::jsonb
  `;
}

async function flushSourceCounters() {
  const newReceived=unflushedNewTokens,newSampled=unflushedSampledNewTokens,migrations=unflushedMigrations;
  if (!newReceived && !migrations) return;
  await prisma.$transaction(async (tx)=>{
    if (newReceived) await tx.$executeRaw`
      INSERT INTO pumpportal_discovery_source_counters(event_type,received_count,sampled_count,last_received_at)
      VALUES('NEW_TOKEN',${newReceived},${newSampled},now()) ON CONFLICT(event_type) DO UPDATE SET
        received_count=pumpportal_discovery_source_counters.received_count+EXCLUDED.received_count,
        sampled_count=pumpportal_discovery_source_counters.sampled_count+EXCLUDED.sampled_count,
        last_received_at=now(),updated_at=now()
    `;
    if (migrations) await tx.$executeRaw`
      INSERT INTO pumpportal_discovery_source_counters(event_type,received_count,sampled_count,last_received_at)
      VALUES('MIGRATION',${migrations},${migrations},now()) ON CONFLICT(event_type) DO UPDATE SET
        received_count=pumpportal_discovery_source_counters.received_count+EXCLUDED.received_count,
        sampled_count=pumpportal_discovery_source_counters.sampled_count+EXCLUDED.sampled_count,
        last_received_at=now(),updated_at=now()
    `;
  });
  unflushedNewTokens-=newReceived; unflushedSampledNewTokens-=newSampled; unflushedMigrations-=migrations;
}

async function dueEvents(eventType:"MIGRATION"|"NEW_TOKEN",limit:number) {
  return prisma.$queryRaw<Array<{mintAddress:string;attempts:number;firstSeenAt:Date;eventType:string}>>`
    SELECT mint_address "mintAddress",attempts,first_seen_at "firstSeenAt",event_type "eventType"
    FROM pumpportal_discovery_events
    WHERE event_type=${eventType} AND status IN ('PENDING','WATCHING') AND next_enrichment_at<=now()
    -- Oldest-due and least-retried work runs first. A recently retried mint
    -- cannot monopolize the front of the migration queue.
    ORDER BY next_enrichment_at ASC,attempts ASC,first_seen_at DESC LIMIT ${limit}
  `;
}

export function pumpPortalRetrySeconds(eventType:"MIGRATION"|"NEW_TOKEN",attempts:number) {
  const base=eventType==="MIGRATION"?15:60;
  return Math.min(eventType==="MIGRATION"?600:900,base*(2**Math.min(Math.max(attempts,0),6)));
}

export function pumpPortalNewTokenCapacity(migrations:Array<{attempts:number}>,baseBatch=30) {
  const unused=Math.max(0,baseBatch-migrations.length);
  // Truly new migrations always receive the complete batch first. When the
  // migration queue contains retries only, add five new-token checks without
  // displacing any migration work.
  return migrations.some((row)=>row.attempts===0)?unused:Math.max(5,unused);
}

async function synchronizeFunnelMilestones() {
  await prisma.$executeRaw`
    UPDATE pumpportal_discovery_events event SET four_snapshot_ready_at=COALESCE(event.four_snapshot_ready_at,now())
    WHERE event.status='ADMITTED' AND event.four_snapshot_ready_at IS NULL
      AND (SELECT count(*) FROM candidate_market_snapshots snapshot WHERE lower(snapshot.token_address)=lower(event.mint_address))>=4
  `;
  await prisma.$executeRaw`
    UPDATE pumpportal_discovery_events event SET v8_approved_at=COALESCE(event.v8_approved_at,
      (SELECT min(decision.created_at) FROM v8_paper_decisions decision
        WHERE lower(decision.token_address)=lower(event.mint_address) AND decision.decision_status='WOULD_BUY'))
    WHERE event.status='ADMITTED' AND event.v8_approved_at IS NULL
  `;
  await prisma.$executeRaw`
    UPDATE pumpportal_discovery_events event SET
      traded_at=COALESCE(event.traded_at,(SELECT min(position.opened_at) FROM paper_positions position
        WHERE lower(position.token_address)=lower(event.mint_address) AND position.strategy_lane='V8')),
      closed_profitable_at=COALESCE(event.closed_profitable_at,(SELECT min(position.closed_at) FROM paper_positions position
        WHERE lower(position.token_address)=lower(event.mint_address) AND position.strategy_lane='V8'
          AND position.closed_at IS NOT NULL AND position.realized_pnl_usd>0))
    WHERE event.status='ADMITTED'
  `;
}

async function processDue() {
  if (processing) return;
  processing = true;
  try {
    await flushSourceCounters();
    await prisma.$executeRaw`
      UPDATE pumpportal_discovery_events SET status='EXPIRED',last_error='DISCOVERY_WINDOW_EXPIRED'
      WHERE status IN ('PENDING','WATCHING') AND first_seen_at<now()-interval '12 hours'
    `;
    await prisma.$executeRaw`
      DELETE FROM pumpportal_discovery_events WHERE status IN ('EXPIRED','INVALID') AND last_seen_at<now()-interval '30 days'
    `;
    // Separate queries guarantee all currently due migrations are selected
    // before any sampled new-token work receives capacity.
    const migrations=await dueEvents("MIGRATION",30);
    const newTokenCapacity=pumpPortalNewTokenCapacity(migrations);
    const due=[...migrations,...await dueEvents("NEW_TOKEN",newTokenCapacity)];
    if (!due.length) {
      await runtimeSafetyService.heartbeat("pumpportal-discovery","OK",{
        receivedNewTokens,receivedMigrations,due:0
      });
      return;
    }
    const pairs = await dexScreenerClient.enrichTokenBatch(env.alertChainId,due.map((row)=>row.mintAddress));
    const byMint = new Map(pairs.map((pair)=>[pair.tokenAddress.toLowerCase(),pair]));
    let enriched=0,admitted=0,waiting=0,expired=0;
    for (const row of due) {
      const pair=byMint.get(row.mintAddress.toLowerCase());
      if (!pair) {
        const retrySeconds=pumpPortalRetrySeconds(row.eventType as "MIGRATION"|"NEW_TOKEN",row.attempts);
        await prisma.$executeRaw`
          UPDATE pumpportal_discovery_events SET status='WATCHING',attempts=attempts+1,last_enriched_at=now(),
            next_enrichment_at=now()+(${retrySeconds} * interval '1 second'),last_error='DEX_PAIR_NOT_AVAILABLE'
          WHERE mint_address=${row.mintAddress}
        `;
        waiting+=1;
        continue;
      }
      enriched+=1;
      const token=await tokenRepository.upsertToken(pair);
      await pairRepository.upsertPair(pair,token.id);
      const marketCap=pair.marketCap ?? pair.fdv ?? 0;
      const ageMinutes=pair.pairCreatedAt ? Math.max(0,(Date.now()-pair.pairCreatedAt.getTime())/60_000) : null;
      await prisma.$executeRaw`
        UPDATE pumpportal_discovery_events SET dex_matched_at=COALESCE(dex_matched_at,now()),
          approaching_band_at=COALESCE(approaching_band_at,CASE WHEN ${marketCap} BETWEEN 15000 AND 39999 THEN now() END),
          entered_v8_band_at=COALESCE(entered_v8_band_at,CASE WHEN ${marketCap} BETWEEN 40000 AND 100000 THEN now() END),
          initial_market_cap_usd=COALESCE(initial_market_cap_usd,${marketCap}),
          initial_liquidity_usd=COALESCE(initial_liquidity_usd,${pair.liquidityUsd ?? 0}),
          initial_volume_5m_usd=COALESCE(initial_volume_5m_usd,${pair.volume5m}),
          initial_txns_5m=COALESCE(initial_txns_5m,${pair.buys5m+pair.sells5m})
        WHERE mint_address=${row.mintAddress}
      `;
      const warmup=isPumpPortalV8Warmup({ marketCap,liquidity:pair.liquidityUsd ?? 0,volume5m:pair.volume5m,
        transactions5m:pair.buys5m+pair.sells5m,ageMinutes });
      await candidateDiscoveryHealthService.recordSources([{source:`pumpportal:${row.eventType.toLowerCase()}`,
        tokenAddress:pair.tokenAddress,fresh:(ageMinutes??9999)<=360,qualified:warmup}]);
      if (warmup) {
        const result=await candidatePoolService.admit({ tokenAddress:pair.tokenAddress,lane:"V8_LOW_CAP_WARMUP",
          source:`pumpportal:${row.eventType.toLowerCase()}`,metadata:{exactMint:true,eventType:row.eventType,discoveryOnly:true} });
        if (result.admitted) {
          await prisma.$executeRaw`
            UPDATE pumpportal_discovery_events SET status='ADMITTED',attempts=attempts+1,last_enriched_at=now(),
              admitted_at=now(),last_error=NULL WHERE mint_address=${row.mintAddress}
          `;
          admitted+=1;
          continue;
        }
      }
      const hopelessNewToken=row.eventType==="NEW_TOKEN" && row.attempts>=2 && marketCap<15_000;
      const shouldExpire=marketCap>100_000 || (ageMinutes!==null && ageMinutes>720) || hopelessNewToken;
      await prisma.$executeRaw`
        UPDATE pumpportal_discovery_events SET status=${shouldExpire ? "EXPIRED" : "WATCHING"},attempts=attempts+1,
          last_enriched_at=now(),next_enrichment_at=now()+interval '1 minute',
          last_error=${hopelessNewToken ? "NEW_TOKEN_NO_PROGRESS" : shouldExpire ? "OUTSIDE_V8_WINDOW" : "NOT_YET_V8_WARMUP"}
        WHERE mint_address=${row.mintAddress}
      `;
      shouldExpire ? expired+=1 : waiting+=1;
    }
    const pendingRows=await prisma.$queryRaw<Array<{count:number}>>`
      SELECT count(*)::int count FROM pumpportal_discovery_events WHERE status IN ('PENDING','WATCHING')
    `;
    if ((pendingRows[0]?.count ?? 0)>env.pumpPortalMaxPendingNewTokens) {
      await prisma.$executeRaw`
        WITH overflow AS (
          SELECT mint_address FROM pumpportal_discovery_events
          WHERE status IN ('PENDING','WATCHING') AND event_type='NEW_TOKEN'
          ORDER BY first_seen_at DESC OFFSET ${env.pumpPortalMaxPendingNewTokens}
        ) UPDATE pumpportal_discovery_events event SET status='EXPIRED',last_error='PENDING_CAP'
          FROM overflow WHERE event.mint_address=overflow.mint_address
      `;
    }
    await synchronizeFunnelMilestones();
    await runtimeSafetyService.heartbeat("pumpportal-discovery","OK",{
      receivedNewTokens,receivedMigrations,due:due.length,enriched,admitted,waiting,expired,
      pending:pendingRows[0]?.count ?? 0,migrationsDue:migrations.length,newTokensDue:due.length-migrations.length
    });
  } catch(error) {
    logger.error("[PUMPPORTAL_DISCOVERY_FAILED]",{error:error instanceof Error?error.message:"Unknown error"});
    await runtimeSafetyService.heartbeat("pumpportal-discovery","ERROR",{
      error:error instanceof Error?error.message:"Unknown error"
    }).catch(()=>undefined);
  } finally { processing=false; }
}

export function startPumpPortalDiscoveryWorker() {
  if (started || !env.pumpPortalEnabled) return;
  started=true;
  pumpPortalWebSocket.onEvent(persistEvent);
  logger.info("[PUMPPORTAL_DISCOVERY_START]",pumpPortalWebSocket.start());
  void processDue();
  setInterval(()=>void processDue(),env.pumpPortalEnrichmentIntervalMs);
}
