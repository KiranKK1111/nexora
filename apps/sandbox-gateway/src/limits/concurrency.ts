/**
 * Counting semaphore with a bounded FIFO queue and a wait timeout.
 *
 * This is the gateway's back-pressure: at most `maxConcurrent` sandboxes run per
 * replica, at most `maxQueue` requests wait, and nobody waits longer than
 * `waitMs`. Everything beyond that is refused immediately, so load beyond capacity
 * costs one cheap 503 instead of memory, sockets and sandbox CPU.
 */

export class QueueFullError extends Error {
  constructor() {
    super('execution queue is full');
    this.name = 'QueueFullError';
  }
}

export class QueueTimeoutError extends Error {
  constructor() {
    super('timed out waiting for an execution slot');
    this.name = 'QueueTimeoutError';
  }
}

export class SemaphoreClosedError extends Error {
  constructor() {
    super('the gateway is shutting down');
    this.name = 'SemaphoreClosedError';
  }
}

export class WaitAbortedError extends Error {
  constructor() {
    super('the caller went away while waiting for an execution slot');
    this.name = 'WaitAbortedError';
  }
}

export interface SemaphoreOptions {
  readonly maxConcurrent: number;
  readonly maxQueue: number;
  readonly waitMs: number;
  readonly now?: () => number;
}

export interface Semaphore {
  /**
   * Run `task` once a slot is free. The slot is released in a `finally`, so a
   * throwing task can never leak capacity. `task` receives how long it queued.
   */
  run<T>(task: (waitedMs: number) => Promise<T>, signal?: AbortSignal): Promise<T>;
  /** Refuse new work and reject everyone still queued. Running tasks continue. */
  close(): void;
  /** Resolves when no task is running. */
  drained(): Promise<void>;
  stats(): { active: number; queued: number };
}

interface Waiter {
  grant: () => void;
  reject: (error: Error) => void;
}

export function createSemaphore(options: SemaphoreOptions): Semaphore {
  const now = options.now ?? Date.now;
  const maxConcurrent = Math.max(1, options.maxConcurrent);
  const queue: Waiter[] = [];
  const drainWaiters: Array<() => void> = [];
  let active = 0;
  let closed = false;

  const release = (): void => {
    const next = queue.shift();
    if (next !== undefined) {
      // Hand the slot straight to the next waiter: `active` stays the same, so a
      // new arrival can never jump the queue between release and grant.
      next.grant();
      return;
    }
    active -= 1;
    if (active === 0) {
      for (const resolve of drainWaiters.splice(0)) resolve();
    }
  };

  /** Resolves with the time spent queued, measured at the moment the slot is granted. */
  const acquire = (signal?: AbortSignal): Promise<number> => {
    if (closed) return Promise.reject(new SemaphoreClosedError());
    if (signal?.aborted === true) return Promise.reject(new WaitAbortedError());
    if (active < maxConcurrent) {
      active += 1;
      return Promise.resolve(0);
    }
    if (queue.length >= options.maxQueue) return Promise.reject(new QueueFullError());

    const enqueuedAt = now();
    return new Promise<number>((resolve, reject) => {
      const cleanup = (): void => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
      };
      const leaveQueue = (error: Error): void => {
        const index = queue.indexOf(waiter);
        if (index === -1) return; // already granted
        queue.splice(index, 1);
        cleanup();
        reject(error);
      };
      const waiter: Waiter = {
        grant: () => {
          cleanup();
          resolve(Math.max(0, now() - enqueuedAt));
        },
        reject: (error) => {
          cleanup();
          reject(error);
        },
      };
      const onAbort = (): void => leaveQueue(new WaitAbortedError());
      const timer = setTimeout(() => leaveQueue(new QueueTimeoutError()), options.waitMs);
      signal?.addEventListener('abort', onAbort, { once: true });
      queue.push(waiter);
    });
  };

  return {
    async run(task, signal) {
      const waitedMs = await acquire(signal);
      try {
        return await task(waitedMs);
      } finally {
        release();
      }
    },
    close() {
      closed = true;
      for (const waiter of queue.splice(0)) waiter.reject(new SemaphoreClosedError());
    },
    drained() {
      if (active === 0) return Promise.resolve();
      return new Promise<void>((resolve) => {
        drainWaiters.push(resolve);
      });
    },
    stats: () => ({ active, queued: queue.length }),
  };
}
