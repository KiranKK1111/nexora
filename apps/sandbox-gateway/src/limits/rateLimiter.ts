/**
 * Token-bucket rate limiter, one bucket per client key.
 *
 * Each key may burst up to `burst` requests and is refilled at `perMinute` tokens
 * per minute. State is per process: with N gateway replicas a client can get up to
 * N times the configured rate, so this is abuse damping, not a precise quota. A
 * global limit belongs at the ingress (see docs/architecture/sandbox-security.md).
 */

export interface RateLimiterOptions {
  readonly perMinute: number;
  readonly burst: number;
  /** Milliseconds clock; injectable for tests. */
  readonly now?: () => number;
  /**
   * Hard cap on tracked keys. Bounds memory even if an attacker rotates source
   * addresses faster than idle buckets expire.
   */
  readonly maxKeys?: number;
}

export type RateDecision =
  | { readonly allowed: true; readonly remaining: number }
  | { readonly allowed: false; readonly retryAfterSeconds: number };

export interface RateLimiter {
  take(key: string): RateDecision;
  /** Drop buckets that have refilled completely. Returns how many were removed. */
  sweep(): number;
  size(): number;
}

interface Bucket {
  tokens: number;
  updatedAt: number;
}

const SWEEP_EVERY_N_TAKES = 1024;

export function createRateLimiter(options: RateLimiterOptions): RateLimiter {
  const now = options.now ?? Date.now;
  const burst = Math.max(1, options.burst);
  const refillPerMs = Math.max(options.perMinute, Number.MIN_VALUE) / 60_000;
  const maxKeys = Math.max(1, options.maxKeys ?? 100_000);
  const buckets = new Map<string, Bucket>();
  let takesSinceSweep = 0;

  const refill = (bucket: Bucket, at: number): void => {
    // `Math.max(0, …)` keeps a clock that steps backwards from draining buckets.
    const elapsed = Math.max(0, at - bucket.updatedAt);
    bucket.tokens = Math.min(burst, bucket.tokens + elapsed * refillPerMs);
    bucket.updatedAt = at;
  };

  const sweep = (): number => {
    const at = now();
    let removed = 0;
    for (const [key, bucket] of buckets) {
      // A full bucket is indistinguishable from no bucket, so forgetting it is free.
      if (bucket.tokens + Math.max(0, at - bucket.updatedAt) * refillPerMs >= burst) {
        buckets.delete(key);
        removed += 1;
      }
    }
    takesSinceSweep = 0;
    return removed;
  };

  return {
    take(key) {
      takesSinceSweep += 1;
      if (takesSinceSweep >= SWEEP_EVERY_N_TAKES) sweep();

      const at = now();
      let bucket = buckets.get(key);
      if (bucket === undefined) {
        if (buckets.size >= maxKeys) {
          sweep();
          // Still full of active clients: evict the oldest entry. Forgetting a
          // bucket only ever errs in that client's favour, and it keeps the map
          // bounded no matter what.
          const oldest = buckets.keys().next();
          if (buckets.size >= maxKeys && oldest.done !== true) buckets.delete(oldest.value);
        }
        bucket = { tokens: burst, updatedAt: at };
        buckets.set(key, bucket);
      } else {
        refill(bucket, at);
      }

      if (bucket.tokens >= 1) {
        bucket.tokens -= 1;
        return { allowed: true, remaining: Math.floor(bucket.tokens) };
      }
      const waitMs = (1 - bucket.tokens) / refillPerMs;
      return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)) };
    },
    sweep,
    size: () => buckets.size,
  };
}
