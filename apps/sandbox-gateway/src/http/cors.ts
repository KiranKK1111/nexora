import type { IncomingMessage, ServerResponse } from 'node:http';
import { HttpError } from './errors';

const ALLOWED_METHODS = 'GET, POST, OPTIONS';
const ALLOWED_HEADERS = 'Content-Type, X-Request-Id';
const EXPOSED_HEADERS = 'Retry-After, X-Request-Id';
const PREFLIGHT_MAX_AGE_SECONDS = '600';

export function isOriginAllowed(origin: string, allowed: readonly string[] | '*'): boolean {
  return allowed === '*' || allowed.includes(origin);
}

/**
 * Apply the CORS policy. Returns `true` when the request was a preflight and has
 * been answered.
 *
 * - An allowed origin is echoed back (never a blanket `*` unless the operator
 *   configured exactly that). Credentials are never allowed: the API has no
 *   cookies or sessions, so there is nothing for a cross-site request to ride on.
 * - A disallowed origin gets no CORS headers, and its preflight is refused. Since
 *   the execution endpoint only accepts `application/json` (always preflighted),
 *   a browser on a foreign origin can never get as far as starting a sandbox.
 * - Requests without an `Origin` header (curl, server-to-server, same-origin GET)
 *   pass through. CORS is a browser rule, not authentication; abuse from
 *   non-browser clients is what the rate and concurrency limits are for.
 */
export function applyCors(
  req: IncomingMessage,
  res: ServerResponse,
  allowed: readonly string[] | '*',
): boolean {
  const origin = req.headers.origin;
  // Responses differ by Origin, so shared caches must key on it.
  res.setHeader('Vary', 'Origin');

  const originAllowed = typeof origin === 'string' && isOriginAllowed(origin, allowed);
  if (originAllowed) {
    res.setHeader('Access-Control-Allow-Origin', allowed === '*' ? '*' : origin);
    res.setHeader('Access-Control-Expose-Headers', EXPOSED_HEADERS);
  }

  const isPreflight =
    req.method === 'OPTIONS' && req.headers['access-control-request-method'] !== undefined;
  if (!isPreflight) return false;

  if (!originAllowed) throw new HttpError(403, 'invalid_request', 'origin is not allowed');
  res.setHeader('Access-Control-Allow-Methods', ALLOWED_METHODS);
  res.setHeader('Access-Control-Allow-Headers', ALLOWED_HEADERS);
  res.setHeader('Access-Control-Max-Age', PREFLIGHT_MAX_AGE_SECONDS);
  res.statusCode = 204;
  res.end();
  return true;
}
