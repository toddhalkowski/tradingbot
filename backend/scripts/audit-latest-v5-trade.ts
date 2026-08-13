import { prisma } from "../src/db/client.js";

const positions = await prisma.$queryRaw<Array<Record<string, unknown>>>`
  SELECT position.id, position.token_address AS "tokenAddress", position.token_symbol AS "tokenSymbol",
    position.status, position.initial_position_size_usd AS "initialPositionSizeUsd",
    position.remaining_position_size_usd AS "remainingPositionSizeUsd",
    position.average_entry_price_usd AS "averageEntryPriceUsd",
    position.realized_pnl_usd AS "realizedPnlUsd", position.realized_return_pct AS "realizedReturnPct",
    position.max_gain_percent AS "maxGainPercent", position.max_drawdown_percent AS "maxDrawdownPercent",
    position.opened_at AS "openedAt", position.closed_at AS "closedAt",
    plan.take_profit_1_hit AS "tp1Hit", plan.take_profit_1_hit_at AS "tp1HitAt",
    plan.take_profit_1_multiple AS "tp1Multiple", plan.take_profit_1_sell_percent AS "tp1SellPercent",
    plan.trailing_stop_active AS "trailingStopActive",
    plan.trailing_stop_activation_percent AS "trailingActivationPercent",
    plan.trailing_stop_distance_percent AS "trailingDistancePercent"
  FROM paper_positions position
  LEFT JOIN paper_sell_plan plan ON plan.paper_position_id = position.id
  WHERE position.strategy_lane = 'V5'
  ORDER BY position.opened_at DESC
  LIMIT 5
`;

const positionId = positions[0]?.id;
const fills = positionId ? await prisma.$queryRaw<Array<Record<string, unknown>>>`
  SELECT fill.side, fill.fill_token_amount AS quantity, fill.fill_price_usd AS "priceUsd",
    fill.fill_size_usd AS "notionalUsd", fill.fee_usd AS "feeUsd",
    fill.slippage_bps AS "slippageBps", fill.created_at AS "createdAt",
    fill.execution_details_json AS "metadata"
  FROM paper_fills fill
  JOIN paper_orders paper_order ON paper_order.id = fill.paper_order_id
  WHERE paper_order.position_id = ${String(positionId)}::uuid
  ORDER BY fill.created_at
` : [];

const events = positionId ? await prisma.$queryRaw<Array<Record<string, unknown>>>`
  SELECT event.event_type AS "eventType", event.price_usd AS "priceUsd",
    event.pnl_percent AS "returnPercent", event.pnl_usd AS "realizedPnlUsd",
    event.message AS reason, event.metadata_json AS "metadata", event.created_at AS "createdAt"
  FROM paper_trade_events event
  WHERE event.paper_position_id = ${String(positionId)}::uuid
  ORDER BY event.created_at
` : [];

const entryContext = positionId ? await prisma.$queryRaw<Array<Record<string, unknown>>>`
  SELECT signal.buy_score AS "buyScore", signal.decision_context_json AS "decisionContext",
    feature.features_json AS "features", feature.risk_features_json AS "riskFeatures",
    feature.market_features_json AS "marketFeatures"
  FROM paper_positions position
  LEFT JOIN buy_signals signal ON signal.id = position.buy_signal_id
  LEFT JOIN trade_feature_snapshots feature ON feature.paper_position_id = position.id
    AND feature.snapshot_type = 'ENTRY'
  WHERE position.id = ${String(positionId)}::uuid
  LIMIT 1
` : [];

console.log(JSON.stringify({ positions, entryContext, latestFills: fills, latestEvents: events }, null, 2));
await prisma.$disconnect();
