/**
 * Caches a readiness probe for a short time. `/readyz` is polled by the kubelet
 * and load balancers; it must not start a process or an API call on every hit.
 */
export function cachedProbe(
  probe: () => Promise<boolean>,
  ttlMs: number,
  now: () => number = Date.now,
): () => Promise<boolean> {
  let checkedAt = Number.NEGATIVE_INFINITY;
  let last: Promise<boolean> | undefined;
  return () => {
    if (last === undefined || now() - checkedAt >= ttlMs) {
      checkedAt = now();
      // A probe that throws means "not ready", never an unhandled rejection.
      last = probe().catch(() => false);
    }
    return last;
  };
}
