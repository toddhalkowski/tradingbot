# Coin Ingestion and Retention

The trading bot should not store every token returned by DEX Screener. The database is intentionally kept focused on higher-quality meme coin opportunities.

## Source of Truth

PostgreSQL is the source of truth for the coins list.

- DEX Screener is used as the public market data feed.
- The backend ingestion job fetches DEX Screener data every 30 seconds.
- Coins are upserted by contract address, so existing coins are updated instead of duplicated.
- `GET /api/coins` reads from PostgreSQL, not directly from DEX Screener.
- Each successful stored update is logged by the backend.
- DEX Screener API failures are retried and logged without crashing the server.

## Store Only Relevant Coins

The ingestion service stores a coin if it meets at least one of these conditions:

- Market cap is between `$100,000` and `$25,000,000`
- Liquidity is greater than `$50,000`
- 24-hour trading volume is greater than `$25,000`
- Pair was listed within the last 7 days
- Trending on DEX Screener
- Purchased by a tracked smart wallet
- Already in the portfolio
- Favorited or manually tracked

Obvious spam or inactive-looking tokens are skipped.

## Cleanup Rules

The cleanup job deletes unprotected coins when any of these are true:

- No activity for 30 days
- Liquidity is less than `$10,000`
- 24-hour volume is near zero
- Coin is marked as spam

Protected coins are not deleted automatically. Protected means:

- Manually tracked
- Favorited
- In portfolio
- Purchased by a tracked smart wallet

## Historical Price Data

Historical price rows are stored only for protected coins:

- Tracked coins
- Favorited coins
- Portfolio coins
- Coins purchased by tracked wallets

This keeps `price_history` small and focused.

## Commands

Run ingestion manually:

```bash
npm --prefix backend run coins:ingest
```

Run cleanup manually:

```bash
npm --prefix backend run coins:cleanup
```

The backend also starts a cleanup interval that runs once every 24 hours while the server process is running.

The backend starts a DEX Screener ingestion interval every 30 seconds while the server process is running. Override the interval with:

```bash
DEXSCREENER_INGESTION_INTERVAL_MS=30000
```

## Main Files

- `backend/src/services/coinRetentionPolicy.ts`
- `backend/src/services/coinIngestionService.ts`
- `backend/src/jobs/coinIngestionJob.ts`
- `backend/src/jobs/coinCleanupJob.ts`
- `backend/scripts/ingest-coins.ts`
- `backend/scripts/cleanup-coins.ts`
- `backend/prisma/migrations/20260713021000_coin_retention_and_price_history/migration.sql`
