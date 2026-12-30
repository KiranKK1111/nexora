import { toRuntimeInfo } from '@nexora/runtime-contracts';
import type { RuntimeRegistry, RuntimesResponse } from '@nexora/runtime-contracts';
import { HttpError } from '../http/errors';
import { sendJson } from '../http/respond';
import type { RouteHandler } from '../http/router';
import type { Runner } from '../runners/runner';

/** Liveness: the process is up and its event loop turns. Deliberately checks nothing else. */
export const healthzHandler: RouteHandler = ({ res }) => {
  sendJson(res, 200, { status: 'ok' });
};

/**
 * Readiness: this replica can run code right now. False while shutting down (so
 * the load balancer drains it) and whenever the runner cannot reach its container
 * platform — including the default `disabled` runner.
 */
export function createReadyzHandler(runner: Runner, isShuttingDown: () => boolean): RouteHandler {
  return async ({ res }) => {
    if (isShuttingDown()) throw new HttpError(503, 'runtime_unavailable', 'shutting down');
    if (!(await runner.ready())) throw new HttpError(503, 'runtime_unavailable', 'the sandbox runner is not ready');
    sendJson(res, 200, { status: 'ready', runner: runner.kind });
  };
}

/** The runtime catalogue the lab builds its language picker from. */
export function createRuntimesHandler(registry: RuntimeRegistry, runner: Runner): RouteHandler {
  return async ({ res }) => {
    const status = (await runner.ready()) ? 'available' : 'unavailable';
    const body: RuntimesResponse = {
      runtimes: registry.list().map((adapter) => toRuntimeInfo(adapter, status)),
    };
    sendJson(res, 200, body);
  };
}
