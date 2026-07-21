# Fast Telegram Meme Coin Alerts

This phase adds a real-data alert pipeline for Solana meme coin signals.

## Safety

- No trading execution.
- No wallet private keys.
- No seed phrases.
- Alerts are informational only.
- Telegram messages include a not-financial-advice footer.

## Fast Path

The alert path is intentionally short:

1. Discover or receive token event from DEX Screener sources.
2. Enrich token with DEX Screener pair data.
3. Apply lightweight filters.
4. Calculate deterministic score.
5. Format text-only Telegram message.
6. Send Telegram immediately.
7. Save token, pair, alert, and latency metrics to Neon after the send attempt.

Database writes do not block Telegram send start.

## Environment

Required for real Telegram sends:

```bash
TELEGRAM_NOTIFICATIONS_ENABLED=true
TELEGRAM_BOT_TOKEN=
TELEGRAM_CHAT_ID=
```

Important tuning values:

```bash
DEX_REQUEST_TIMEOUT_MS=2500
TELEGRAM_TIMEOUT_MS=3000
DB_WRITE_TIMEOUT_MS=3000
ALERT_COOLDOWN_MINUTES=15
ENABLE_TELEGRAM_LINK_PREVIEW=false
ENABLE_LIVE_ALERT_WORKER=false
```

`ENABLE_LIVE_ALERT_WORKER=false` keeps automatic alerts disabled by default so local restarts do not spam Telegram. Use the test endpoint/scripts for controlled one-off sends. Set it to `true` when you want automatic discovery alerts.

## Endpoints

- `GET /api/live/tokens`
- `GET /api/live/alerts`
- `GET /api/live/pairs/:pairAddress`
- `GET /api/live/status`
- `GET /api/metrics/notification-latency`
- `POST /api/test/telegram`
- `POST /api/test/dex-token`
- `POST /api/test/send-alert`

Example body for token endpoints:

```json
{
  "tokenAddress": "SOLANA_TOKEN_ADDRESS"
}
```

## Scripts

Send one Telegram test message:

```bash
npm run test:telegram
```

Fetch and normalize live DEX Screener data:

```bash
npm run test:dex
```

Run live DEX data -> score -> Telegram -> DB save:

```bash
npm run test:pipeline
```

## Latency Logs

Each persisted alert logs:

```text
[ALERT_LATENCY]
```

with:

- enrichmentMs
- scoringMs
- telegramMs
- dbMs
- totalToTelegramMs
- totalPipelineMs

The metrics endpoint returns average Telegram latency, p50/p95 total time to Telegram, recent slow alerts, failure count, and retry count.
