import type { IncomingMessage } from 'node:http';
import { HttpError } from './errors';

/**
 * How much of an already-rejected upload we are willing to swallow so the client
 * can still read the 413 (closing mid-upload usually surfaces as a connection
 * reset instead of a status code). Bounded in bytes and time.
 */
const DRAIN_MAX_BYTES = 8 * 1024 * 1024;
const DRAIN_MAX_MS = 5_000;

/** Discard the rest of a rejected request body, then cut the connection if it keeps coming. */
export function drainRejectedBody(req: IncomingMessage): void {
  if (req.complete || req.destroyed) return;
  let drained = 0;
  const timer = setTimeout(() => req.destroy(), DRAIN_MAX_MS);
  timer.unref();
  req.on('data', (chunk: Buffer) => {
    drained += chunk.length;
    if (drained > DRAIN_MAX_BYTES) req.destroy();
  });
  req.on('end', () => clearTimeout(timer));
  req.on('close', () => clearTimeout(timer));
  req.on('error', () => clearTimeout(timer));
  req.resume();
}

/**
 * Read a request body with a hard byte cap.
 *
 * The cap is enforced twice: up front from `Content-Length` (nothing is read at
 * all) and while streaming (for chunked uploads or a lying header). At no point is
 * more than `maxBytes` held in memory.
 */
export function readBody(req: IncomingMessage, maxBytes: number): Promise<Buffer> {
  const tooLarge = (): HttpError =>
    new HttpError(413, 'payload_too_large', `request body must be at most ${maxBytes} bytes`, {
      closeConnection: true,
    });

  const declared = req.headers['content-length'];
  if (declared !== undefined && (!/^\d+$/.test(declared) || Number(declared) > maxBytes)) {
    return Promise.reject(
      /^\d+$/.test(declared) ? tooLarge() : new HttpError(400, 'invalid_request', 'invalid Content-Length'),
    );
  }

  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;

    const detach = (): void => {
      req.off('data', onData);
      req.off('end', onEnd);
      req.off('error', onError);
      req.off('close', onClose);
    };
    const onData = (chunk: Buffer): void => {
      size += chunk.length;
      if (size > maxBytes) {
        detach();
        chunks.length = 0; // release what was buffered so far
        reject(tooLarge());
        return;
      }
      chunks.push(chunk);
    };
    const onEnd = (): void => {
      detach();
      resolve(Buffer.concat(chunks, size));
    };
    const onError = (): void => {
      detach();
      reject(new HttpError(400, 'invalid_request', 'request body could not be read'));
    };
    const onClose = (): void => {
      // 'close' without 'end': the client hung up mid-upload.
      if (req.complete) return;
      detach();
      reject(new HttpError(400, 'invalid_request', 'request was aborted'));
    };

    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
    req.on('close', onClose);
  });
}

/**
 * Read and parse a JSON body.
 *
 * `Content-Type: application/json` is required on purpose. Besides being correct,
 * it makes every browser request to this endpoint a "non-simple" CORS request, so
 * a page on another origin cannot fire executions with a plain form post: the
 * browser must preflight, and the preflight is answered by the CORS allow-list.
 */
export async function readJsonBody(req: IncomingMessage, maxBytes: number): Promise<unknown> {
  const contentType = (req.headers['content-type'] ?? '').split(';', 1)[0]?.trim().toLowerCase();
  if (contentType !== 'application/json') {
    throw new HttpError(415, 'invalid_request', 'Content-Type must be application/json');
  }
  const body = await readBody(req, maxBytes);
  try {
    return JSON.parse(body.toString('utf8')) as unknown;
  } catch {
    throw new HttpError(400, 'invalid_request', 'request body is not valid JSON');
  }
}
