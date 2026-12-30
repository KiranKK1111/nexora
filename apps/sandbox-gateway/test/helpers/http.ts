import { createServer, request } from 'node:http';
import type { IncomingHttpHeaders, Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { defaultRegistry } from '@nexora/runtime-contracts';
import { createApp } from '../../src/app';
import type { App, AppDeps } from '../../src/app';
import type { ExecutionJob, RawExecution, Runner } from '../../src/runners/runner';
import { testConfig } from './fixtures';
import { rawExecution, report } from './report';

export interface TestResponse {
  status: number;
  headers: IncomingHttpHeaders;
  text: string;
  json: () => unknown;
}

export interface TestRequest {
  method?: string;
  path: string;
  headers?: Record<string, string>;
  /** Objects are sent as JSON; strings and buffers verbatim. */
  body?: unknown;
  /** Send the body in chunks with `Transfer-Encoding: chunked` (no Content-Length). */
  chunked?: boolean;
}

export interface TestServer {
  port: number;
  app: App;
  server: Server;
  auditLines: Array<Record<string, unknown>>;
  send(req: TestRequest): Promise<TestResponse>;
  close(): Promise<void>;
}

/** An in-memory runner: records jobs and answers with a canned (or computed) outcome. */
export function fakeRunner(
  behaviour: (job: ExecutionJob) => Promise<RawExecution> | RawExecution = () =>
    rawExecution(report({ run: { code: 0, out: 'ok\n' } })),
): Runner & { jobs: ExecutionJob[]; isReady: boolean } {
  const runner = {
    kind: 'fake',
    jobs: [] as ExecutionJob[],
    isReady: true,
    ready: () => Promise.resolve(runner.isReady),
    execute: async (job: ExecutionJob) => {
      runner.jobs.push(job);
      return behaviour(job);
    },
  };
  return runner;
}

export async function startTestServer(
  deps: Partial<AppDeps> & { env?: Record<string, string> } = {},
): Promise<TestServer> {
  const auditLines: Array<Record<string, unknown>> = [];
  const app = createApp({
    config: deps.config ?? testConfig(deps.env),
    registry: deps.registry ?? defaultRegistry,
    runner: deps.runner ?? fakeRunner(),
    now: deps.now,
    logger: deps.logger,
    newExecutionId: deps.newExecutionId,
    auditSink: (line) => auditLines.push(JSON.parse(line) as Record<string, unknown>),
  });
  const server = createServer(app.handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  const send = ({ method = 'GET', path, headers = {}, body, chunked = false }: TestRequest): Promise<TestResponse> =>
    new Promise<TestResponse>((resolve, reject) => {
      let payload: Buffer | undefined;
      const finalHeaders: Record<string, string> = { ...headers };
      if (body !== undefined) {
        if (typeof body === 'string') payload = Buffer.from(body, 'utf8');
        else if (Buffer.isBuffer(body)) payload = body;
        else {
          payload = Buffer.from(JSON.stringify(body), 'utf8');
          finalHeaders['content-type'] ??= 'application/json';
        }
        if (!chunked) finalHeaders['content-length'] = String(payload.length);
      }
      const req = request({ host: '127.0.0.1', port, method, path, headers: finalHeaders, agent: false }, (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            text,
            json: () => JSON.parse(text) as unknown,
          });
        });
        res.on('error', reject);
      });
      req.on('error', reject);
      if (payload !== undefined && chunked) {
        // Write in pieces; ignore write errors once the server has answered and closed.
        const piece = 64 * 1024;
        for (let offset = 0; offset < payload.length; offset += piece) {
          req.write(payload.subarray(offset, offset + piece));
        }
        req.end();
      } else {
        req.end(payload);
      }
    });

  return {
    port,
    app,
    server,
    auditLines,
    send,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

export const validRequest = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  language: 'python',
  files: [{ path: 'main.py', content: 'print("hi")\n' }],
  ...overrides,
});
