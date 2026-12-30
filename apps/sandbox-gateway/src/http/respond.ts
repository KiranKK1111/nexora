import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { drainRejectedBody } from './body';
import { toApiError } from './errors';
import type { HttpError } from './errors';

/**
 * Headers for every response. The API only ever returns JSON, so the browser is
 * told to treat it as nothing else: no sniffing, no framing, no caching (results
 * are per-request), no active content. HSTS is left to the TLS-terminating ingress.
 */
export function setSecurityHeaders(res: ServerResponse): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store');
}

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;

/**
 * Reuse the caller's request id only if it is short and plain; otherwise mint
 * one. An unchecked id would let a client write arbitrary text into our logs and
 * response headers.
 */
export function resolveRequestId(req: IncomingMessage): string {
  const supplied = req.headers['x-request-id'];
  return typeof supplied === 'string' && REQUEST_ID_PATTERN.test(supplied) ? supplied : randomUUID();
}

export function sendJson(res: ServerResponse, status: number, body: unknown): void {
  if (res.headersSent || res.writableEnded) return;
  const payload = Buffer.from(JSON.stringify(body), 'utf8');
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Length', payload.length);
  res.end(payload);
}

export function sendError(req: IncomingMessage, res: ServerResponse, error: HttpError): void {
  if (res.headersSent || res.writableEnded) return;
  for (const [name, value] of Object.entries(error.headers)) res.setHeader(name, value);
  if (error.retryAfterSeconds !== undefined) {
    res.setHeader('Retry-After', String(error.retryAfterSeconds));
  }
  if (error.closeConnection) {
    res.setHeader('Connection', 'close');
    drainRejectedBody(req);
  }
  sendJson(res, error.status, toApiError(error));
}
