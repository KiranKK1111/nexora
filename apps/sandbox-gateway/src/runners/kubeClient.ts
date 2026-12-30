/**
 * A very small Kubernetes API client for in-cluster use: bearer token from the
 * pod's service account, TLS verified against the cluster CA. No client library.
 *
 * Transport note: Node's global `fetch` cannot be given a custom CA without the
 * `undici` package, which is not a `node:` built-in. The default transport
 * therefore uses `node:https`, wrapped in a fetch-shaped function so tests can
 * substitute a mock.
 */
import { readFile } from 'node:fs/promises';
import { Agent, request } from 'node:https';

export const SERVICE_ACCOUNT_DIR = '/var/run/secrets/kubernetes.io/serviceaccount';

export interface KubeFetchInit {
  readonly method: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: string;
  readonly signal?: AbortSignal;
}

export interface KubeFetchResponse {
  readonly status: number;
  /** Bytes, not text: pod logs carry the report and must not be re-encoded. */
  arrayBuffer(): Promise<ArrayBuffer>;
}

/** Structurally compatible with the global `fetch`. */
export type KubeFetch = (url: string, init: KubeFetchInit) => Promise<KubeFetchResponse>;

const CA_REFRESH_MS = 5 * 60_000;
const DEFAULT_MAX_RESPONSE_BYTES = 8 * 1024 * 1024;

export interface HttpsFetchOptions {
  readonly caFile: string;
  readonly maxResponseBytes?: number;
  readonly now?: () => number;
}

/** `fetch`-shaped HTTPS transport that trusts exactly the given CA bundle. */
export function createHttpsFetch(options: HttpsFetchOptions): KubeFetch {
  const now = options.now ?? Date.now;
  const maxBytes = options.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES;
  let current: { agent: Agent; ca: string; loadedAt: number } | undefined;

  // Cluster CAs rotate rarely but do rotate; re-read the mounted file periodically
  // and build a new agent only when the content changed.
  const agentFor = async (): Promise<Agent> => {
    if (current !== undefined && now() - current.loadedAt < CA_REFRESH_MS) return current.agent;
    const ca = await readFile(options.caFile, 'utf8');
    if (current !== undefined && current.ca === ca) {
      current.loadedAt = now();
      return current.agent;
    }
    current?.agent.destroy();
    current = { agent: new Agent({ ca, keepAlive: true, maxSockets: 64 }), ca, loadedAt: now() };
    return current.agent;
  };

  return async (url, init) => {
    const agent = await agentFor();
    return new Promise<KubeFetchResponse>((resolve, reject) => {
      const req = request(
        url,
        { method: init.method, headers: { ...init.headers }, agent, signal: init.signal },
        (res) => {
          const chunks: Buffer[] = [];
          let size = 0;
          res.on('data', (chunk: Buffer) => {
            size += chunk.length;
            if (size > maxBytes) {
              req.destroy(new Error('Kubernetes API response exceeded the size cap'));
              return;
            }
            chunks.push(chunk);
          });
          res.on('error', reject);
          res.on('end', () => {
            const body = Buffer.concat(chunks);
            resolve({
              status: res.statusCode ?? 0,
              arrayBuffer: () =>
                Promise.resolve(
                  body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer,
                ),
            });
          });
        },
      );
      req.on('error', reject);
      req.end(init.body);
    });
  };
}

export interface KubeApiResponse {
  readonly status: number;
  readonly body: Buffer;
}

export interface KubeApiRequest {
  readonly body?: unknown;
  readonly contentType?: string;
}

export interface KubeApi {
  request(method: string, path: string, options?: KubeApiRequest): Promise<KubeApiResponse>;
}

export interface KubeApiOptions {
  /** e.g. `https://10.96.0.1:443` */
  readonly baseUrl: string;
  readonly fetch: KubeFetch;
  readonly readToken: () => Promise<string>;
  readonly requestTimeoutMs?: number;
}

export function createKubeApi(options: KubeApiOptions): KubeApi {
  const timeoutMs = options.requestTimeoutMs ?? 10_000;
  return {
    async request(method, path, requestOptions = {}) {
      const token = await options.readToken();
      const headers: Record<string, string> = {
        accept: 'application/json, */*',
        authorization: `Bearer ${token}`,
      };
      let body: string | undefined;
      if (requestOptions.body !== undefined) {
        body = JSON.stringify(requestOptions.body);
        headers['content-type'] = requestOptions.contentType ?? 'application/json';
      }
      const response = await options.fetch(`${options.baseUrl}${path}`, {
        method,
        headers,
        body,
        signal: AbortSignal.timeout(timeoutMs),
      });
      return { status: response.status, body: Buffer.from(await response.arrayBuffer()) };
    },
  };
}

/**
 * Reads the projected service-account token. Kubernetes rotates the file about
 * hourly, so it is re-read after a short cache window instead of once at start-up.
 */
export function createTokenReader(
  tokenFile: string,
  cacheMs = 60_000,
  now: () => number = Date.now,
): () => Promise<string> {
  let cached: { token: string; readAt: number } | undefined;
  return async () => {
    if (cached !== undefined && now() - cached.readAt < cacheMs) return cached.token;
    const token = (await readFile(tokenFile, 'utf8')).trim();
    cached = { token, readAt: now() };
    return token;
  };
}

/** Best-effort extraction of the `message` of a Kubernetes `Status` object. */
export function statusMessage(body: Buffer): string {
  try {
    const parsed: unknown = JSON.parse(body.toString('utf8'));
    if (typeof parsed === 'object' && parsed !== null && 'message' in parsed) {
      const { message } = parsed as { message: unknown };
      if (typeof message === 'string') return message.slice(0, 500);
    }
  } catch {
    // not JSON
  }
  return '';
}
