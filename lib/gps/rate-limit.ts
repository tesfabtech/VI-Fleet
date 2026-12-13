export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

const globalForRateLimit = globalThis as unknown as {
  __viFleetGpsRateBuckets?: Map<string, number[]>;
};

function getBuckets(): Map<string, number[]> {
  if (!globalForRateLimit.__viFleetGpsRateBuckets) {
    globalForRateLimit.__viFleetGpsRateBuckets = new Map();
  }
  return globalForRateLimit.__viFleetGpsRateBuckets;
}

/**
 * Lightweight in-memory sliding-window rate limiter keyed by authenticated source or user ID.
 */
export function checkSlidingWindowRateLimit(
  key: string,
  options: { maxRequests: number; windowMs: number; nowMs?: number },
): RateLimitResult {
  const nowMs = options.nowMs ?? Date.now();
  const windowStart = nowMs - options.windowMs;
  const buckets = getBuckets();

  const existing = buckets.get(key) ?? [];
  const active = existing.filter((ts) => ts > windowStart);

  if (active.length >= options.maxRequests) {
    const oldest = active[0] ?? nowMs;
    const retryAfterMs = Math.max(1000, oldest + options.windowMs - nowMs);
    buckets.set(key, active);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
    };
  }

  active.push(nowMs);
  buckets.set(key, active);

  // Periodic map bound check to avoid unbounded memory growth
  if (buckets.size > 10_000) {
    for (const [bucketKey, timestamps] of buckets.entries()) {
      if (timestamps.length === 0 || timestamps[timestamps.length - 1] <= windowStart) {
        buckets.delete(bucketKey);
      }
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, options.maxRequests - active.length),
    retryAfterSeconds: 0,
  };
}
