import { prisma } from "../src/db/client.js";

const repaired = await prisma.$executeRaw`
  UPDATE paper_positions position
  SET tp1_hit = true,
      updated_at = now()
  FROM paper_sell_plan plan
  WHERE plan.paper_position_id = position.id
    AND plan.take_profit_1_hit = true
    AND position.tp1_hit = false
`;

console.log(JSON.stringify({ repairedTp1PositionFlags: repaired }));
await prisma.$disconnect();
