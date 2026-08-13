import { prisma } from "../src/db/client.js";

const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
  SELECT n.id, n.event_type AS "eventType", n.status, n.message, n.created_at AS "createdAt",
    n.paper_position_id AS "positionId", p.token_symbol AS "tokenSymbol", p.strategy_lane AS "strategyLane",
    p.status AS "positionStatus", p.realized_pnl_usd::float8 AS "positionPnlUsd",
    f.side AS "fillSide", f.fill_token_amount::float8 AS "fillQuantity",
    f.fill_price_usd::float8 AS "fillPriceUsd", f.fee_usd::float8 AS "feeUsd",
    f.slippage_bps::float8 / 100 AS "slippagePercent"
  FROM notification_outbox n
  LEFT JOIN paper_positions p ON p.id=n.paper_position_id
  LEFT JOIN paper_fills f ON f.id=n.paper_fill_id
  WHERE p.strategy_lane='V5'
  ORDER BY n.created_at DESC LIMIT 50
`;

console.log(JSON.stringify(rows, null, 2));
await prisma.$disconnect();
