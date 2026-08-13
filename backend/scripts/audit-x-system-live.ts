import { prisma } from "../src/db/client.js";

const [scans, posts, calls, timing, returns, profiles, topProfiles, convergence, identities, curatedYield, unresolved, recentCalls] = await Promise.all([
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT count(*)::int total,
      count(*) FILTER (WHERE status='COMPLETED')::int completed,
      count(*) FILTER (WHERE status='FAILED')::int failed,
      round(avg(post_count) FILTER (WHERE status='COMPLETED'),2) average_posts,
      round(avg(candidate_count) FILTER (WHERE status='COMPLETED'),2) average_candidates,
      max(finished_at) FILTER (WHERE status='COMPLETED') latest_success
    FROM x_narrative_scans
  `,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT count(*)::int total,
      count(*) FILTER (WHERE cardinality(token_addresses)>0)::int exact_address_posts,
      count(*) FILTER (WHERE cardinality(cashtags)>0)::int cashtag_posts,
      count(*) FILTER (WHERE post_type='ORIGINAL')::int originals,
      count(*) FILTER (WHERE post_type='REPLY')::int replies,
      count(*) FILTER (WHERE post_type='QUOTE')::int quotes,
      count(*) FILTER (WHERE post_type='RETWEET')::int retweets,
      count(*) FILTER (WHERE cardinality(coordination_flags)>0)::int coordination_flagged,
      count(*) FILTER (WHERE cardinality(link_safety_flags)>0)::int unsafe_link_flagged,
      count(DISTINCT author_id)::int authors
    FROM x_narrative_posts
  `,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT count(*)::int total,
      count(*) FILTER (WHERE measurement_completeness_status='COMPLETE')::int complete,
      count(*) FILTER (WHERE measurement_completeness_status='PARTIAL')::int partial,
      count(*) FILTER (WHERE measurement_completeness_status='INSUFFICIENT_DATA')::int insufficient,
      count(*) FILTER (WHERE posting_anchor_distance_seconds <= 900)::int reliable_anchor,
      count(*) FILTER (WHERE return_5m_percent IS NOT NULL)::int measured_5m,
      count(*) FILTER (WHERE return_15m_percent IS NOT NULL)::int measured_15m,
      count(*) FILTER (WHERE return_1h_percent IS NOT NULL)::int measured_1h,
      count(*) FILTER (WHERE return_6h_percent IS NOT NULL)::int measured_6h,
      count(*) FILTER (WHERE return_24h_percent IS NOT NULL)::int measured_24h,
      count(DISTINCT token_address)::int unique_tokens,
      count(DISTINCT author_id)::int unique_authors
    FROM x_profile_token_calls
  `,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT coalesce(timing_classification,'UNMEASURED') classification, count(*)::int count
    FROM x_profile_token_calls GROUP BY 1 ORDER BY 2 DESC
  `,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT round(avg(net_return_5m_percent),2) avg_net_5m,
      round(avg(net_return_15m_percent),2) avg_net_15m,
      round(avg(net_return_1h_percent),2) avg_net_1h,
      round(avg(net_return_6h_percent),2) avg_net_6h,
      round(avg(net_return_24h_percent),2) avg_net_24h,
      count(*) FILTER (WHERE net_return_1h_percent > 0)::int positive_net_1h,
      count(*) FILTER (WHERE net_return_1h_percent IS NOT NULL)::int measured_net_1h,
      count(*) FILTER (WHERE exit_liquidity_sufficient_1h=true)::int exit_liquidity_ok_1h
    FROM x_profile_token_calls
  `,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT coalesce(watchlist_group,'NONE') watchlist_group,
      count(*)::int profiles,
      sum(measured_call_count)::int measured_calls,
      sum(timing_measured_call_count)::int timing_calls
    FROM x_profile_reputations GROUP BY 1 ORDER BY 1
  `,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT coalesce(username,author_id) author, watchlist_role, watchlist_group,
      measured_call_count, timing_measured_call_count, reputation_score,
      round(average_net_return_24h,2) average_net_return_24h,
      early_discovery_count, breakout_confirmation_count, late_amplifier_count,
      peak_adjacent_count, rug_exposure_count, coordinated_promotion_count
    FROM x_profile_reputations
    ORDER BY measured_call_count DESC, timing_measured_call_count DESC, reputation_score DESC
    LIMIT 20
  `,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT count(*)::int total,
      round(avg(independent_author_count),2) average_independent_authors,
      count(*) FILTER (WHERE independent_author_count >= 2)::int independent_convergences,
      count(*) FILTER (WHERE relative_to_breakout='BEFORE_BREAKOUT')::int before_breakout,
      count(*) FILTER (WHERE relative_to_breakout='AFTER_BREAKOUT')::int after_breakout,
      round(avg(convergence_score),2) average_score
    FROM x_token_convergence_observations
  `,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT role, resolution_status, count(*)::int count
    FROM x_curated_account_identities GROUP BY role,resolution_status ORDER BY role,resolution_status
  `,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT i.role, count(DISTINCT i.stable_author_id)::int accounts_seen,
      count(DISTINCT p.post_id)::int posts, count(DISTINCT c.id)::int exact_calls,
      count(DISTINCT c.id) FILTER (WHERE c.measurement_completeness_status='COMPLETE')::int complete_calls
    FROM x_curated_account_identities i
    LEFT JOIN x_narrative_posts p ON p.author_id=i.stable_author_id
    LEFT JOIN x_profile_token_calls c ON c.post_id=p.post_id
    WHERE i.resolution_status='VERIFIED'
    GROUP BY i.role ORDER BY i.role
  `,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT configured_username, role, resolution_error
    FROM x_curated_account_identities WHERE resolution_status <> 'VERIFIED'
  `,
  prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT c.mentioned_at, coalesce(r.username,c.author_id) author, c.token_symbol,
      c.measurement_completeness_status status, c.posting_anchor_distance_seconds anchor_seconds,
      c.return_5m_percent, c.return_15m_percent, c.return_1h_percent,
      c.timing_classification, c.measurement_missing_horizons, c.measurement_failure_reasons
    FROM x_profile_token_calls c LEFT JOIN x_profile_reputations r ON r.author_id=c.author_id
    ORDER BY c.mentioned_at DESC LIMIT 20
  `
]);

console.log(JSON.stringify({ scans: scans[0], posts: posts[0], calls: calls[0], timing, returns: returns[0], profiles, topProfiles, convergence: convergence[0], identities, curatedYield, unresolved, recentCalls }, null, 2));
await prisma.$disconnect();
