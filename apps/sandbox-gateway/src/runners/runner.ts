/**
 * A Runner executes one prepared job in an isolated container and reports what it
 * observed. Runners know about container platforms; they know nothing about HTTP,
 * languages or result semantics.
 *
 * There is intentionally no runner that executes code in the gateway's own
 * process, container or host. The only implementations are `disabled` (refuses),
 * `docker` and `kubernetes`.
 */
import type { RuntimeAdapter, SourceFile } from '@nexora/runtime-contracts';

export interface ExecutionJob {
  /** Lowercase alphanumeric id; safe as a container / Kubernetes object name suffix. */
  readonly id: string;
  readonly adapter: RuntimeAdapter;
  readonly files: readonly SourceFile[];
  readonly entry: string;
  readonly stdin: string;
  /** Aborted when the client disconnects, so an abandoned sandbox is torn down early. */
  readonly signal?: AbortSignal;
}

/** What a runner observed from outside the sandbox. */
export interface RawExecution {
  /** Bytes the supervisor wrote to the container's stdout (the framed report). */
  readonly report: Uint8Array;
  /** The container produced more than the allowed report size; `report` is unusable. */
  readonly reportOverflow: boolean;
  /** The container platform reported an out-of-memory kill of the container. */
  readonly oomKilled: boolean;
  /** The runner's outer wall-clock deadline fired and it killed the sandbox. */
  readonly deadlineExceeded: boolean;
}

export type RunnerErrorCode = 'runtime_unavailable' | 'busy' | 'internal_error';

/**
 * A failure of the platform rather than of the learner's program: no container
 * runtime, no capacity, API errors. Mapped to an HTTP error, never to a result.
 */
export class RunnerError extends Error {
  constructor(
    readonly code: RunnerErrorCode,
    message: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'RunnerError';
  }
}

/** The client went away; nobody is waiting for the result. */
export class ExecutionAbortedError extends Error {
  constructor() {
    super('execution aborted');
    this.name = 'ExecutionAbortedError';
  }
}

export interface Runner {
  readonly kind: string;
  /** Cheap, cached check that the container platform is reachable. */
  ready(): Promise<boolean>;
  execute(job: ExecutionJob): Promise<RawExecution>;
}
