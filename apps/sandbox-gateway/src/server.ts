/**
 * Process entry point: configuration, wiring, listening, graceful shutdown.
 */
import { createServer } from 'node:http';
import { defaultRegistry } from '@nexora/runtime-contracts';
import { createApp } from './app';
import { ConfigError, loadConfig } from './config';
import type { GatewayConfig } from './config';
import { createLogger } from './log';
import { createRunner } from './runners/index';

const SWEEP_INTERVAL_MS = 30_000;

function readConfig(): GatewayConfig {
  try {
    return loadConfig();
  } catch (error) {
    if (error instanceof ConfigError) {
      process.stderr.write(`${error.message}\n`);
      process.exit(78); // EX_CONFIG
    }
    throw error;
  }
}

const config = readConfig();
const logger = createLogger(config.logLevel);
const runner = createRunner(config, logger);
const app = createApp({ config, registry: defaultRegistry, runner, logger });

const server = createServer({ maxHeaderSize: 16 * 1024 }, app.handler);

// Slow-client defences. A client gets 10 s to send its headers and 30 s to send
// the whole request; neither limits how long an execution may then take.
server.headersTimeout = 10_000;
server.requestTimeout = 30_000;
// Longer than the idle timeout of common load balancers (60 s), so the balancer —
// not this server — closes idle keep-alive connections. The reverse causes
// sporadic 502s when a request races the close.
server.keepAliveTimeout = 65_000;

const sweeper = setInterval(() => app.sweep(), SWEEP_INTERVAL_MS);
sweeper.unref();

server.listen(config.port, () => {
  const address = server.address();
  logger.info('sandbox gateway listening', {
    port: typeof address === 'object' && address !== null ? address.port : config.port,
    basePath: config.basePath,
    runner: runner.kind,
    runtimes: defaultRegistry.list().map((adapter) => adapter.id),
    maxConcurrent: config.maxConcurrent,
    maxQueue: config.maxQueue,
  });
  if (runner.kind === 'disabled') {
    logger.warn('RUNNER is disabled: every execution will be answered with runtime_unavailable');
  }
});

let shuttingDown = false;

/**
 * Graceful shutdown:
 *   1. report not-ready and refuse new executions (queued ones get a retryable 503),
 *   2. stop accepting connections,
 *   3. let in-flight executions finish and their responses flush,
 *   4. exit — or, when the grace period runs out, exit anyway.
 * Sandboxes of executions cut off in step 4 are removed by their own deadlines
 * (`--rm` + timeouts in Docker, activeDeadlineSeconds + TTL in Kubernetes).
 */
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info('shutting down', { signal, graceMs: config.shutdownGraceMs });
  clearInterval(sweeper);
  app.beginShutdown();

  const force = setTimeout(() => {
    logger.warn('grace period elapsed with executions still running; exiting');
    server.closeAllConnections();
    process.exit(1);
  }, config.shutdownGraceMs);

  // Keep-alive connections only count as idle once their response has been sent,
  // so keep nudging until the last one is gone.
  const closeIdle = setInterval(() => server.closeIdleConnections(), 200);

  server.close(() => {
    clearTimeout(force);
    clearInterval(closeIdle);
    logger.info('shutdown complete');
    process.exit(0);
  });
  server.closeIdleConnections();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
