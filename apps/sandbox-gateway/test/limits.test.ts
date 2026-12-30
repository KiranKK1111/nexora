import { describe, expect, it } from 'vitest';
import {
  QueueFullError,
  QueueTimeoutError,
  SemaphoreClosedError,
  WaitAbortedError,
  createSemaphore,
} from '../src/limits/concurrency';
import { createRateLimiter } from '../src/limits/rateLimiter';

function clock(start = 1_000_000) {
  let current = start;
  return { now: () => current, advance: (ms: number) => (current += ms) };
}

/** A promise plus its resolver, to hold a semaphore slot until the test lets go. */
function gate<T = void>() {
  let open!: (value: T) => void;
  const promise = new Promise<T>((resolve) => {
    open = resolve;
  });
  return { promise, open };
}

const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

describe('rate limiter (token bucket)', () => {
  it('allows a burst, then refuses with a Retry-After', () => {
    const time = clock();
    const limiter = createRateLimiter({ perMinute: 60, burst: 3, now: time.now });
    expect(limiter.take('a')).toEqual({ allowed: true, remaining: 2 });
    expect(limiter.take('a').allowed).toBe(true);
    expect(limiter.take('a').allowed).toBe(true);
    expect(limiter.take('a')).toEqual({ allowed: false, retryAfterSeconds: 1 });
  });

  it('refills at the configured rate and never beyond the burst size', () => {
    const time = clock();
    const limiter = createRateLimiter({ perMinute: 6, burst: 2, now: time.now }); // one token per 10 s
    limiter.take('a');
    limiter.take('a');
    expect(limiter.take('a')).toEqual({ allowed: false, retryAfterSeconds: 10 });
    time.advance(4_000);
    expect(limiter.take('a')).toEqual({ allowed: false, retryAfterSeconds: 6 });
    time.advance(6_000);
    expect(limiter.take('a').allowed).toBe(true);
    expect(limiter.take('a').allowed).toBe(false);
    time.advance(3_600_000); // a long idle period still only yields `burst` tokens
    expect(limiter.take('a').allowed).toBe(true);
    expect(limiter.take('a').allowed).toBe(true);
    expect(limiter.take('a').allowed).toBe(false);
  });

  it('keeps clients independent', () => {
    const time = clock();
    const limiter = createRateLimiter({ perMinute: 60, burst: 1, now: time.now });
    expect(limiter.take('a').allowed).toBe(true);
    expect(limiter.take('a').allowed).toBe(false);
    expect(limiter.take('b').allowed).toBe(true);
  });

  it('evicts idle buckets on sweep and keeps active ones', () => {
    const time = clock();
    const limiter = createRateLimiter({ perMinute: 60, burst: 2, now: time.now });
    limiter.take('idle');
    limiter.take('busy');
    limiter.take('busy');
    expect(limiter.size()).toBe(2);
    time.advance(1_000); // "idle" is full again, "busy" is not
    expect(limiter.sweep()).toBe(1);
    expect(limiter.size()).toBe(1);
    time.advance(60_000);
    expect(limiter.sweep()).toBe(1);
    expect(limiter.size()).toBe(0);
  });

  it('sweeps by itself, so memory is bounded without an external timer', () => {
    const time = clock();
    const limiter = createRateLimiter({ perMinute: 600, burst: 1, now: time.now });
    for (let i = 0; i < 5_000; i += 1) {
      limiter.take(`client-${i}`);
      time.advance(10);
    }
    // Buckets refill after 100 ms; only recent ones may remain.
    expect(limiter.size()).toBeLessThan(1_100);
  });

  it('never tracks more than maxKeys clients', () => {
    const time = clock();
    const limiter = createRateLimiter({ perMinute: 1, burst: 1, now: time.now, maxKeys: 50 });
    for (let i = 0; i < 500; i += 1) limiter.take(`flood-${i}`);
    expect(limiter.size()).toBeLessThanOrEqual(50);
  });

  it('is not confused by a clock that steps backwards', () => {
    const time = clock();
    const limiter = createRateLimiter({ perMinute: 60, burst: 1, now: time.now });
    limiter.take('a');
    time.advance(-5_000);
    expect(limiter.take('a').allowed).toBe(false);
  });
});

describe('semaphore (bounded queue)', () => {
  it('runs up to maxConcurrent tasks at once and queues the rest in FIFO order', async () => {
    const semaphore = createSemaphore({ maxConcurrent: 2, maxQueue: 10, waitMs: 5_000 });
    const order: string[] = [];
    const gates = [gate(), gate(), gate(), gate()];
    const tasks = gates.map((g, index) =>
      semaphore.run(async () => {
        order.push(`start-${index}`);
        await g.promise;
        return index;
      }),
    );
    await tick();
    expect(order).toEqual(['start-0', 'start-1']);
    expect(semaphore.stats()).toEqual({ active: 2, queued: 2 });

    gates[0]?.open();
    await tick();
    expect(order).toEqual(['start-0', 'start-1', 'start-2']);
    gates[1]?.open();
    gates[2]?.open();
    gates[3]?.open();
    expect(await Promise.all(tasks)).toEqual([0, 1, 2, 3]);
    expect(semaphore.stats()).toEqual({ active: 0, queued: 0 });
  });

  it('rejects immediately when the queue is full', async () => {
    const semaphore = createSemaphore({ maxConcurrent: 1, maxQueue: 1, waitMs: 5_000 });
    const hold = gate();
    const running = semaphore.run(() => hold.promise);
    const queued = semaphore.run(async () => 'queued');
    await expect(semaphore.run(async () => 'overflow')).rejects.toBeInstanceOf(QueueFullError);
    hold.open();
    await running;
    expect(await queued).toBe('queued');
  });

  it('with maxQueue 0 nothing ever waits', async () => {
    const semaphore = createSemaphore({ maxConcurrent: 1, maxQueue: 0, waitMs: 5_000 });
    const hold = gate();
    const running = semaphore.run(() => hold.promise);
    await expect(semaphore.run(async () => 1)).rejects.toBeInstanceOf(QueueFullError);
    hold.open();
    await running;
  });

  it('times out waiters and frees their queue position', async () => {
    const semaphore = createSemaphore({ maxConcurrent: 1, maxQueue: 1, waitMs: 30 });
    const hold = gate();
    const running = semaphore.run(() => hold.promise);
    let ran = false;
    await expect(
      semaphore.run(async () => {
        ran = true;
      }),
    ).rejects.toBeInstanceOf(QueueTimeoutError);
    expect(ran).toBe(false);
    expect(semaphore.stats()).toEqual({ active: 1, queued: 0 });
    hold.open();
    await running;
    expect(await semaphore.run(async () => 'next')).toBe('next');
  });

  it('releases the slot when a task throws', async () => {
    const semaphore = createSemaphore({ maxConcurrent: 1, maxQueue: 0, waitMs: 1_000 });
    await expect(
      semaphore.run(async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(semaphore.stats().active).toBe(0);
    expect(await semaphore.run(async () => 'still works')).toBe('still works');
  });

  it('reports how long a task waited', async () => {
    const time = clock();
    const semaphore = createSemaphore({ maxConcurrent: 1, maxQueue: 1, waitMs: 5_000, now: time.now });
    const hold = gate();
    const first = semaphore.run(async (waited) => {
      await hold.promise;
      return waited;
    });
    const second = semaphore.run(async (waited) => waited);
    time.advance(1_234);
    hold.open();
    expect(await first).toBe(0);
    expect(await second).toBe(1_234);
  });

  it('drops a waiter whose caller aborted, without running its task', async () => {
    const semaphore = createSemaphore({ maxConcurrent: 1, maxQueue: 5, waitMs: 5_000 });
    const hold = gate();
    const running = semaphore.run(() => hold.promise);
    const controller = new AbortController();
    let ran = false;
    const waiting = semaphore.run(async () => {
      ran = true;
    }, controller.signal);
    await tick();
    controller.abort();
    await expect(waiting).rejects.toBeInstanceOf(WaitAbortedError);
    expect(semaphore.stats().queued).toBe(0);
    hold.open();
    await running;
    expect(ran).toBe(false);

    const alreadyAborted = AbortSignal.abort();
    await expect(semaphore.run(async () => 1, alreadyAborted)).rejects.toBeInstanceOf(WaitAbortedError);
  });

  it('on close rejects queued and new work but lets running tasks finish', async () => {
    const semaphore = createSemaphore({ maxConcurrent: 1, maxQueue: 5, waitMs: 5_000 });
    const hold = gate<string>();
    const running = semaphore.run(() => hold.promise);
    const queued = semaphore.run(async () => 'never');
    const queuedOutcome = queued.then(
      () => 'resolved',
      (error: unknown) => error,
    );
    await tick();

    let drained = false;
    const drain = semaphore.drained().then(() => {
      drained = true;
    });
    semaphore.close();

    expect(await queuedOutcome).toBeInstanceOf(SemaphoreClosedError);
    await expect(semaphore.run(async () => 1)).rejects.toBeInstanceOf(SemaphoreClosedError);
    await tick();
    expect(drained).toBe(false);

    hold.open('finished');
    expect(await running).toBe('finished');
    await drain;
    expect(drained).toBe(true);
  });

  it('drained() resolves at once when idle', async () => {
    const semaphore = createSemaphore({ maxConcurrent: 2, maxQueue: 2, waitMs: 100 });
    await expect(semaphore.drained()).resolves.toBeUndefined();
  });
});
