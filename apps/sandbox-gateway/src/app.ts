/**
 * Composition root of the HTTP application, free of process-level concerns
 * (listening, signals, env) so tests can drive it over a real socket with a fake
 * runner and a fake clock.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { RuntimeRegistry } from '@nexora/runtime-contracts';
import { createAuditor } from './audit';
import type { GatewayConfig } from './config';
import { applyCors } from './http/cors';
import { HttpError, asHttpError } from './http/errors';
import { resolveRequestId, sendError, setSecurityHeaders } from './http/respond';
import { clientAddress, createRouter } from './http/router';
import { createSemaphore } from './limits/concurrency';
import type { Semaphore } from './limits/concurrency';
import { createRateLimiter } from './limits/rateLimiter';
import type { RateLimiter } from './limits/rateLimiter';
import { createLogger } from './log';
import type { LogSink, Logger } from './log';
import { createExecutionsHandler } from './routes/executions';
import { createReadyzHandler, createRuntimesHandler, healthzHandler } from './routes/system';
import type { Runner } from './runners/runner';

export interface AppDeps {
  readonly config: GatewayConfig;
  readonly registry: RuntimeRegistry;
  readonly runner: Runner;
  /** Milliseconds clock used for rate limiting and durations. */
  readonly now?: () => number;
  readonly logger?: Logger;
  /** Where audit lines go; stdout by default. */
  readonly auditSink?: LogSink;
  readonly newExecutionId?: () => string;
}

export interface App {
  readonly handler: (req: IncomingMessage, res: ServerResponse) => void;
  readonly limiter: RateLimiter;
  readonly semaphore: Semaphore;
  /** Stop taking executions and report not-ready; in-flight executions continue. */
  beginShutdown(): void;
  /** Resolves when no execution is running. */
  drained(): Promise<void>;
  /** Periodic housekeeping (evict idle rate-limit buckets). */
  sweep(): void;
}

export function createApp(deps: AppDeps): App {
  const { config, registry, runner } = deps;
  const now = deps.now ?? Date.now;
  const logger = deps.logger ?? createLogger(config.logLevel);
  let shuttingDown = false;

  const limiter = createRateLimiter({
    perMinute: config.rateLimitPerMin,
    burst: config.rateLimitBurst,
    now,
  });
  const semaphore = createSemaphore({
    maxConcurrent: config.maxConcurrent,
    maxQueue: config.maxQueue,
    waitMs: config.queueWaitMs,
    now,
  });
  const auditor = createAuditor({ sink: deps.auditSink, now, enabled: config.logLevel !== 'silent' });

  const router = createRouter(config.basePath);
  router.add('GET', '/healthz', healthzHandler);
  router.add('GET', '/readyz', createReadyzHandler(runner, () => shuttingDown));
  router.add('GET', '/v1/runtimes', createRuntimesHandler(registry, runner));
  router.add(
    'POST',
    '/v1/executions',
    createExecutionsHandler({
      registry,
      runner,
      limiter,
      semaphore,
      auditor,
      logger,
      now,
      newExecutionId: deps.newExecutionId,
    }),
  );

  const handle = async (req: IncomingMessage, res: ServerResponse, requestId: string): Promise<void> => {
    try {
      if (applyCors(req, res, config.allowedOrigins)) return;
      const route = router.resolve(req.method, req.url);
      await route({ req, res, requestId, clientAddress: clientAddress(req, config.trustProxy) });
    } catch (error) {
      if (!(error instanceof HttpError)) {
        logger.error('unhandled error', {
          requestId,
          error: error instanceof Error ? (error.stack ?? error.message) : String(error),
        });
      }
      sendError(req, res, asHttpError(error));
    }
  };

  return {
    handler(req, res) {
      const requestId = resolveRequestId(req);
      setSecurityHeaders(res);
      res.setHeader('X-Request-Id', requestId);
      void handle(req, res, requestId);
    },
    limiter,
    semaphore,
    beginShutdown() {
      shuttingDown = true;
      semaphore.close();
    },
    drained: () => semaphore.drained(),
    sweep() {
      limiter.sweep();
    },
  };
}
