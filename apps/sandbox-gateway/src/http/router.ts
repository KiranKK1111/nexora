import type { IncomingMessage, ServerResponse } from 'node:http';
import { HttpError } from './errors';

export interface RequestContext {
  readonly req: IncomingMessage;
  readonly res: ServerResponse;
  readonly requestId: string;
  /** Client address used for rate limiting and (hashed) auditing. */
  readonly clientAddress: string;
}

export type RouteHandler = (ctx: RequestContext) => Promise<void> | void;

export interface Router {
  add(method: 'GET' | 'POST', path: string, handler: RouteHandler): void;
  /** Find the handler for a request, or throw the appropriate 404 / 405. */
  resolve(method: string | undefined, url: string | undefined): RouteHandler;
}

/**
 * Exact-match router. Paths are static strings, compared without decoding, so
 * there is no pattern syntax to get wrong and no `%2e%2e` normalisation to worry
 * about: an unknown byte sequence is simply a 404.
 */
export function createRouter(basePath: string): Router {
  const routes = new Map<string, Map<string, RouteHandler>>();

  return {
    add(method, path, handler) {
      const full = `${basePath}${path}`;
      const methods = routes.get(full) ?? new Map<string, RouteHandler>();
      methods.set(method, handler);
      routes.set(full, methods);
    },
    resolve(method, url) {
      const raw = url ?? '/';
      const queryStart = raw.indexOf('?');
      const path = queryStart === -1 ? raw : raw.slice(0, queryStart);
      const methods = routes.get(path);
      if (methods === undefined) throw new HttpError(404, 'not_found', 'no such endpoint');
      // HEAD is answered by the GET handler; Node omits the body for HEAD responses.
      const handler = methods.get(method === 'HEAD' ? 'GET' : (method ?? ''));
      if (handler === undefined) {
        throw new HttpError(405, 'invalid_request', 'method not allowed', {
          headers: { Allow: [...methods.keys(), 'OPTIONS'].join(', ') },
        });
      }
      return handler;
    },
  };
}

/**
 * The client's address. Behind a trusted reverse proxy (`TRUST_PROXY=true`) this is
 * the first `X-Forwarded-For` hop; otherwise the socket's peer.
 *
 * The header is only as trustworthy as the proxy in front: the ingress must
 * overwrite (not append to) any `X-Forwarded-For` sent by the client, or a client
 * can pick its own rate-limit bucket. Never enable TRUST_PROXY when the gateway is
 * reachable directly.
 */
export function clientAddress(req: IncomingMessage, trustProxy: boolean): string {
  if (trustProxy) {
    const header = req.headers['x-forwarded-for'];
    const first = (Array.isArray(header) ? header[0] : header)?.split(',', 1)[0]?.trim();
    // Length-capped so a giant header cannot become a giant map key.
    if (first !== undefined && first !== '' && first.length <= 64) return first;
  }
  return req.socket.remoteAddress ?? 'unknown';
}
