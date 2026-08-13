import { prisma } from "../src/db/client.js";
const rows=await prisma.$queryRaw<Array<Record<string,unknown>>>`
 SELECT owner_id "ownerId",heartbeat_at "heartbeatAt",expires_at "expiresAt",metadata_json "metadata"
 FROM worker_leases WHERE lease_name='trading-runtime-primary'`;
console.log(JSON.stringify(rows,null,2));await prisma.$disconnect();
