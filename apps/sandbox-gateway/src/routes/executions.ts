/**
 * POST /v1/executions — validate, rate-limit, queue, run in a sandbox, respond.
 *
 * Synchronous and stateless: everything about an execution lives in this one
 * request, so any replica can serve any request. A program that fails to compile
 * or crashes is still HTTP 200 — the *service* worked; `status` describes the
 * program. HTTP errors are reserved for requests we refused or could not serve.
 */
import { randomBytes } from 'node:crypto';
import {
  MAX_REQUEST_BODY_BYTES,
  PAYLOAD_TOO_LARGE_ISSUE,
  executionRequestSchema,
  resolveEntry,
  utf8ByteLength,
} from '@nexora/runtime-contracts';
import type {
  ExecutionRequest,
  ExecutionResult,
  ProgramOutput,
  RuntimeAdapter,
  RuntimeRegistry,
} from '@nexora/runtime-contracts';
import type { AuditEntry, Auditor } from '../audit';
import { readJsonBody } from '../http/body';
import { HttpError } from '../http/errors';
import { sendJson } from '../http/respond';
import type { RouteHandler } from '../http/router';
import {
  QueueFullError,
  QueueTimeoutError,
  SemaphoreClosedError,
  WaitAbortedError,
} from '../limits/concurrency';
import type { Semaphore } from '../limits/concurrency';
import type { RateLimiter } from '../limits/rateLimiter';
import type { Logger } from '../log';
import { ExecutionAbortedError, RunnerError } from '../runners/runner';
import type { ExecutionJob, Runner } from '../runners/runner';
import { interpretExecution } from '../sandbox/report';
import type { InterpretedExecution } from '../sandbox/report';
import { TarError } from '../sandbox/tar';

export interface ExecutionsDeps {
  readonly registry: RuntimeRegistry;
  readonly runner: Runner;
  readonly limiter: RateLimiter;
  readonly semaphore: Semaphore;
  readonly auditor: Auditor;
  readonly logger: Logger;
  readonly now: () => number;
  readonly newExecutionId?: () => string;
}

/** 80 random bits as lowercase hex: unguessable, and valid in container and Kubernetes object names. */
export function randomExecutionId(): string {
  return randomBytes(10).toString('hex');
}

type ParseFailure = ReturnType<typeof executionRequestSchema.safeParse> & { success: false };

function validationError(failure: ParseFailure): HttpError {
  const { issues } = failure.error;
  const oversized = issues.find(
    (issue) => issue.code === 'custom' && issue.params?.apiCode === PAYLOAD_TOO_LARGE_ISSUE,
  );
  if (oversized !== undefined) return new HttpError(413, 'payload_too_large', oversized.message);
  // Report the first few problems with their location. Zod messages describe the
  // rule that was broken; they do not echo file contents.
  const summary = issues
    .slice(0, 3)
    .map((issue) => (issue.path.length > 0 ? `${issue.path.join('.')}: ${issue.message}` : issue.message))
    .join('; ');
  return new HttpError(400, 'invalid_request', summary || 'invalid request');
}

/** Map failures of the queue and the runner to their HTTP shape. `null` = the client is gone. */
function executionError(error: unknown): HttpError | null {
  if (error instanceof HttpError) return error;
  if (error instanceof QueueFullError) {
    return new HttpError(503, 'busy', 'the sandbox is at capacity, try again shortly', { retryAfterSeconds: 2 });
  }
  if (error instanceof QueueTimeoutError) {
    return new HttpError(503, 'busy', 'timed out waiting for a free sandbox', { retryAfterSeconds: 5 });
  }
  if (error instanceof SemaphoreClosedError) {
    // This replica is shutting down; another one will take the retry.
    return new HttpError(503, 'busy', 'this server is restarting, try again', { retryAfterSeconds: 1 });
  }
  if (error instanceof WaitAbortedError || error instanceof ExecutionAbortedError) return null;
  if (error instanceof RunnerError) {
    if (error.code === 'internal_error') return new HttpError(500, 'internal_error', 'internal error');
    return new HttpError(503, error.code, error.message, { retryAfterSeconds: error.retryAfterSeconds });
  }
  if (error instanceof TarError) return new HttpError(400, 'invalid_request', error.message);
  throw error;
}

function normalizeOutput(adapter: RuntimeAdapter, interpreted: InterpretedExecution): ProgramOutput {
  const raw: ProgramOutput = {
    stdout: interpreted.stdout,
    stderr: interpreted.stderr,
    ...(interpreted.compile === undefined
      ? {}
      : { compile: { stdout: interpreted.compile.stdout, stderr: interpreted.compile.stderr } }),
  };
  if (adapter.normalizeResult === undefined) return raw;
  try {
    return adapter.normalizeResult(raw);
  } catch {
    // A buggy tidy-up hook must not cost the learner their output.
    return raw;
  }
}

export function toExecutionResult(
  id: string,
  adapter: RuntimeAdapter,
  interpreted: InterpretedExecution,
): ExecutionResult {
  const output = normalizeOutput(adapter, interpreted);
  return {
    id,
    language: adapter.id,
    runtime: { id: adapter.id, version: adapter.version },
    status: interpreted.status,
    stdout: output.stdout,
    stderr: output.stderr,
    exitCode: interpreted.exitCode,
    durationMs: interpreted.durationMs,
    ...(interpreted.compile === undefined
      ? {}
      : {
          compile: {
            stdout: output.compile?.stdout ?? interpreted.compile.stdout,
            stderr: output.compile?.stderr ?? interpreted.compile.stderr,
            exitCode: interpreted.compile.exitCode,
            durationMs: interpreted.compile.durationMs,
          },
        }),
    truncated: interpreted.truncated,
  };
}

export function createExecutionsHandler(deps: ExecutionsDeps): RouteHandler {
  const { registry, runner, limiter, semaphore, auditor, logger, now } = deps;
  const newExecutionId = deps.newExecutionId ?? randomExecutionId;

  const buildJob = (request: ExecutionRequest, signal: AbortSignal): ExecutionJob => {
    const adapter = registry.get(request.language);
    if (adapter === undefined) {
      throw new HttpError(400, 'unsupported_language', `language "${request.language}" is not supported`);
    }
    const paths = request.files.map((file) => file.path);
    const resolved = resolveEntry(adapter, paths, request.entry);
    if (!resolved.ok) throw new HttpError(400, 'invalid_request', resolved.message);
    const problem = adapter.validate?.({ entry: resolved.entry, files: paths }) ?? null;
    if (problem !== null) throw new HttpError(400, 'invalid_request', problem);
    return {
      id: newExecutionId(),
      adapter,
      files: request.files,
      entry: resolved.entry,
      stdin: request.stdin ?? '',
      signal,
    };
  };

  return async ({ req, res, requestId, clientAddress }) => {
    const startedAt = now();
    const audit: AuditEntry = {
      requestId,
      client: auditor.hashClient(clientAddress),
      outcome: 'rejected',
      totalMs: 0,
    };
    // If the client disconnects, stop waiting / tear the sandbox down: nobody will
    // read the result, and an abandoned sandbox is capacity someone else needs.
    const abort = new AbortController();
    const onClose = (): void => {
      if (!res.writableEnded) abort.abort();
    };
    res.on('close', onClose);

    try {
      // Rate limit first — before reading the body — so a flood costs as little as possible.
      const decision = limiter.take(clientAddress);
      if (!decision.allowed) {
        throw new HttpError(429, 'rate_limited', 'too many requests, slow down', {
          retryAfterSeconds: decision.retryAfterSeconds,
        });
      }

      const parsed = executionRequestSchema.safeParse(await readJsonBody(req, MAX_REQUEST_BODY_BYTES));
      if (!parsed.success) throw validationError(parsed);
      const request = parsed.data;
      audit.language = request.language;
      audit.fileCount = request.files.length;
      audit.sourceBytes = request.files.reduce((sum, file) => sum + utf8ByteLength(file.content), 0);

      const job = buildJob(request, abort.signal);
      audit.executionId = job.id;

      const raw = await semaphore.run((waitedMs) => {
        audit.queueWaitMs = waitedMs;
        return runner.execute(job);
      }, abort.signal);

      const interpreted = interpretExecution(raw);
      audit.outcome = 'executed';
      audit.status = interpreted.status;
      audit.runMs = interpreted.durationMs;
      audit.compileMs = interpreted.compile?.durationMs;

      if (interpreted.status === 'internal_error' && logger.debugEnabled && interpreted.diagnostics !== undefined) {
        // Supervisor diagnostics (shell errors from inside the sandbox). Debug level
        // only: the file they come from sits in the workspace, so a hostile program
        // could have written to it. Never enable debug logging as a default.
        logger.debug('sandbox supervisor diagnostics', { executionId: job.id, detail: interpreted.diagnostics });
      }

      sendJson(res, 200, toExecutionResult(job.id, job.adapter, interpreted));
    } catch (error) {
      let httpError: HttpError | null;
      try {
        httpError = executionError(error);
      } catch (unexpected) {
        // Not a failure we know how to describe: record it and let the app's
        // top-level handler log it and answer with a generic 500.
        audit.outcome = 'failed';
        audit.errorCode = 'internal_error';
        throw unexpected;
      }
      if (httpError === null) {
        audit.outcome = 'aborted';
        return;
      }
      // 4xx, 429 and busy: we refused the request. Anything else: we tried and could not serve it.
      audit.outcome = httpError.status >= 500 && httpError.code !== 'busy' ? 'failed' : 'rejected';
      audit.errorCode = httpError.code;
      throw httpError;
    } finally {
      res.off('close', onClose);
      audit.totalMs = Math.max(0, now() - startedAt);
      auditor.record(audit);
    }
  };
}
