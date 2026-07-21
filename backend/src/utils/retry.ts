type RetryOptions = {
  retries: number;
  delayMs: number;
  shouldRetry?: (error: unknown) => boolean;
};

export async function withRetry<T>(operation: () => Promise<T>, options: RetryOptions): Promise<{ value: T; retries: number }> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= options.retries; attempt += 1) {
    try {
      const value = await operation();
      return { value, retries: attempt };
    } catch (error) {
      lastError = error;
      const retryable = options.shouldRetry ? options.shouldRetry(error) : true;
      if (!retryable || attempt >= options.retries) break;
      await new Promise((resolve) => setTimeout(resolve, options.delayMs * (attempt + 1)));
    }
  }

  throw lastError;
}

export function isTemporaryHttpError(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  return message.includes("429") || message.includes("500") || message.includes("502") || message.includes("503") || message.includes("504") || message.includes("aborted");
}
