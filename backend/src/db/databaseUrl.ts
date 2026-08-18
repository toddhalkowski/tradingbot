const DEFAULT_CONNECTION_LIMIT = 10;
const DEFAULT_POOL_TIMEOUT_SECONDS = 20;

function positiveInteger(value: string | undefined, fallback: number) {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function boundedDatabaseUrl(
  value: string | undefined,
  options: { connectionLimit?: number; poolTimeoutSeconds?: number } = {}
) {
  if (!value) return value;
  try {
    const url = new URL(value);
    const configuredLimit = options.connectionLimit ?? positiveInteger(
      process.env.DATABASE_POOL_CONNECTION_LIMIT,
      DEFAULT_CONNECTION_LIMIT
    );
    const existingLimit = positiveInteger(url.searchParams.get("connection_limit") ?? undefined, configuredLimit);
    url.searchParams.set("connection_limit", String(Math.min(existingLimit, configuredLimit)));
    if (!url.searchParams.has("pool_timeout")) {
      url.searchParams.set("pool_timeout", String(options.poolTimeoutSeconds ?? positiveInteger(
        process.env.DATABASE_POOL_TIMEOUT_SECONDS,
        DEFAULT_POOL_TIMEOUT_SECONDS
      )));
    }
    return url.toString();
  } catch {
    // Preserve the original value so Prisma returns its normal sanitized
    // connection-string error instead of exposing database credentials here.
    return value;
  }
}
