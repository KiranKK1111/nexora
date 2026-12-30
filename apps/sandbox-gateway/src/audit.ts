/**
 * Audit trail: one structured JSON line per execution attempt.
 *
 * What is recorded is deliberately limited to metadata. Source code, stdin and
 * program output are NEVER logged — learners paste all sorts of things into an
 * editor, and logs are read by more people and kept for longer than a request
 * lives. The `AuditEntry` type has no field that could carry them.
 */
import { createHash, randomBytes } from 'node:crypto';
import type { ApiErrorCode, ExecutionStatus } from '@nexora/runtime-contracts';
import { stdoutSink } from './log';
import type { LogSink } from './log';

export interface AuditEntry {
  requestId: string;
  /** Absent when the request was rejected before an execution id was assigned. */
  executionId?: string;
  language?: string;
  /** Salted hash of the client address — see `hashClient`. */
  client: string;
  sourceBytes?: number;
  fileCount?: number;
  /**
   * `executed`  a sandbox ran and a result was returned (see `status`);
   * `rejected`  the request was refused (invalid, rate-limited, busy);
   * `failed`    the platform could not serve it (no runner, internal error);
   * `aborted`   the client disconnected before a result existed.
   */
  outcome: 'executed' | 'rejected' | 'failed' | 'aborted';
  status?: ExecutionStatus;
  errorCode?: ApiErrorCode;
  queueWaitMs?: number;
  compileMs?: number;
  runMs?: number;
  /** Wall-clock time spent on the whole request. */
  totalMs: number;
}

export interface Auditor {
  record(entry: AuditEntry): void;
  hashClient(address: string): string;
}

export interface AuditorOptions {
  sink?: LogSink;
  /** Override only in tests. */
  salt?: Buffer;
  now?: () => number;
  enabled?: boolean;
}

export function createAuditor(options: AuditorOptions = {}): Auditor {
  const sink = options.sink ?? stdoutSink;
  const now = options.now ?? Date.now;
  const enabled = options.enabled ?? true;
  // A fresh random salt per process: hashes let an operator see "the same client
  // sent these 400 requests" within one replica's lifetime, but cannot be reversed
  // to an IP by brute-forcing the (small) IPv4 space, and cannot be joined across
  // replicas or restarts.
  const salt = options.salt ?? randomBytes(32);

  return {
    hashClient(address) {
      return createHash('sha256').update(salt).update(address).digest('hex');
    },
    record(entry) {
      if (!enabled) return;
      sink(
        JSON.stringify({
          time: new Date(now()).toISOString(),
          type: 'audit',
          event: 'execution',
          ...entry,
        }),
      );
    },
  };
}
