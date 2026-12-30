import {
  MAX_REQUEST_BODY_BYTES,
  MAX_TOTAL_SOURCE_BYTES,
  apiErrorSchema,
  createRegistry,
  executionResultSchema,
  javaAdapter,
  pythonAdapter,
  runtimesResponseSchema,
} from '@nexora/runtime-contracts';
import type { ApiError, ExecutionResult } from '@nexora/runtime-contracts';
import { afterEach, describe, expect, it } from 'vitest';
import { createDisabledRunner } from '../src/runners/disabledRunner';
import { RunnerError } from '../src/runners/runner';
import type { RawExecution } from '../src/runners/runner';
import { fakeRunner, startTestServer, validRequest } from './helpers/http';
import type { TestResponse, TestServer } from './helpers/http';
import { rawExecution, report } from './helpers/report';

let server: TestServer | undefined;
const start = async (...args: Parameters<typeof startTestServer>): Promise<TestServer> => {
  server = await startTestServer(...args);
  return server;
};
afterEach(async () => {
  await server?.close();
  server = undefined;
});

const post = (target: TestServer, body: unknown, headers: Record<string, string> = {}, path = '/v1/executions') =>
  target.send({ method: 'POST', path, body, headers });

function apiError(response: TestResponse): ApiError['error'] {
  const parsed = apiErrorSchema.safeParse(response.json());
  expect(parsed.success, `not an ApiError: ${response.text}`).toBe(true);
  return (parsed.data as ApiError).error;
}

function gate() {
  let open!: () => void;
  const promise = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { promise, open };
}

const until = async (condition: () => boolean, timeoutMs = 2_000): Promise<void> => {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error('condition not reached in time');
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
};

describe('system routes', () => {
  it('GET /healthz is always 200, even with no runner', async () => {
    const target = await start({ runner: createDisabledRunner() });
    const response = await target.send({ path: '/healthz' });
    expect(response.status).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
  });

  it('GET /readyz follows the runner', async () => {
    const runner = fakeRunner();
    const target = await start({ runner });
    expect((await target.send({ path: '/readyz' })).status).toBe(200);
    runner.isReady = false;
    const notReady = await target.send({ path: '/readyz' });
    expect(notReady.status).toBe(503);
    expect(apiError(notReady).code).toBe('runtime_unavailable');
  });

  it('GET /readyz is 503 with the default (disabled) runner — it fails closed', async () => {
    const target = await start({ runner: createDisabledRunner() });
    expect((await target.send({ path: '/readyz' })).status).toBe(503);
  });

  it('GET /readyz turns 503 once shutdown begins, so load balancers drain the replica', async () => {
    const target = await start();
    target.app.beginShutdown();
    expect((await target.send({ path: '/readyz' })).status).toBe(503);
    expect((await target.send({ path: '/healthz' })).status).toBe(200);
  });

  it('GET /v1/runtimes lists the registry and reflects availability', async () => {
    const runner = fakeRunner();
    const target = await start({ runner });
    const response = await target.send({ path: '/v1/runtimes' });
    expect(response.status).toBe(200);
    const body = runtimesResponseSchema.parse(response.json());
    expect(body.runtimes.map((runtime) => runtime.id)).toEqual(['java', 'python', 'javascript', 'typescript', 'c', 'cpp', 'rust', 'ruby', 'php', 'bash', 'go', 'kotlin', 'csharp', 'swift', 'dart']);
    expect(body.runtimes[0]).toEqual({
      id: 'java',
      name: 'Java',
      version: '25',
      entryFile: 'Main.java',
      status: 'available',
      template: javaAdapter.template,
      verified: javaAdapter.verified,
    });
    runner.isReady = false;
    const unavailable = runtimesResponseSchema.parse((await target.send({ path: '/v1/runtimes' })).json());
    expect(unavailable.runtimes.every((runtime) => runtime.status === 'unavailable')).toBe(true);
  });

  it('answers unknown paths with 404 not_found and wrong methods with 405', async () => {
    const target = await start();
    const missing = await target.send({ path: '/v1/nope' });
    expect(missing.status).toBe(404);
    expect(apiError(missing).code).toBe('not_found');
    for (const path of ['/v1/executions/', '/v1//executions', '/V1/executions', '/v1/executions/../runtimes', '/']) {
      expect((await target.send({ path })).status, path).toBe(404);
    }
    const wrongMethod = await target.send({ method: 'GET', path: '/v1/executions' });
    expect(wrongMethod.status).toBe(405);
    expect(wrongMethod.headers.allow).toContain('POST');
    expect((await target.send({ method: 'DELETE', path: '/healthz' })).status).toBe(405);
  });

  it('sets security headers and a request id on every response', async () => {
    const target = await start();
    for (const response of [
      await target.send({ path: '/healthz' }),
      await target.send({ path: '/nope' }),
      await post(target, validRequest()),
    ]) {
      expect(response.headers['x-content-type-options']).toBe('nosniff');
      expect(response.headers['x-frame-options']).toBe('DENY');
      expect(response.headers['content-security-policy']).toContain("default-src 'none'");
      expect(response.headers['referrer-policy']).toBe('no-referrer');
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.headers['content-type']).toBe('application/json; charset=utf-8');
      expect(response.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    }
  });

  it('echoes a well-formed X-Request-Id and replaces a hostile one', async () => {
    const target = await start();
    const kept = await target.send({ path: '/healthz', headers: { 'x-request-id': 'lab-req_42.a' } });
    expect(kept.headers['x-request-id']).toBe('lab-req_42.a');
    const replaced = await target.send({ path: '/healthz', headers: { 'x-request-id': 'x"} {"forged":"line' } });
    expect(replaced.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('BASE_PATH', () => {
  it('serves every route under the prefix and nothing outside it', async () => {
    const target = await start({ env: { BASE_PATH: '/api/sandbox' } });
    expect((await target.send({ path: '/api/sandbox/healthz' })).status).toBe(200);
    expect((await target.send({ path: '/api/sandbox/readyz' })).status).toBe(200);
    expect((await target.send({ path: '/api/sandbox/v1/runtimes' })).status).toBe(200);
    expect((await post(target, validRequest(), {}, '/api/sandbox/v1/executions')).status).toBe(200);
    expect((await target.send({ path: '/healthz' })).status).toBe(404);
    expect((await post(target, validRequest())).status).toBe(404);
    expect((await target.send({ path: '/api/sandbox' })).status).toBe(404);
  });

  it('ignores the query string when routing', async () => {
    const target = await start({ env: { BASE_PATH: '/api/sandbox' } });
    expect((await target.send({ path: '/api/sandbox/healthz?probe=1' })).status).toBe(200);
  });
});

describe('POST /v1/executions', () => {
  it('runs a valid request and returns an ExecutionResult', async () => {
    const runner = fakeRunner(() => rawExecution(report({ run: { code: 0, ms: 41, out: 'hi\n' } })));
    const target = await start({ runner, newExecutionId: () => 'exec0001' });
    const response = await post(target, validRequest({ stdin: 'data' }));
    expect(response.status).toBe(200);
    const result = executionResultSchema.parse(response.json());
    expect(result).toEqual({
      id: 'exec0001',
      language: 'python',
      runtime: { id: 'python', version: '3.13' },
      status: 'success',
      stdout: 'hi\n',
      stderr: '',
      exitCode: 0,
      durationMs: 41,
      truncated: false,
    } satisfies ExecutionResult);

    expect(runner.jobs).toHaveLength(1);
    expect(runner.jobs[0]).toMatchObject({
      id: 'exec0001',
      adapter: pythonAdapter,
      entry: 'main.py',
      stdin: 'data',
      files: [{ path: 'main.py', content: 'print("hi")\n' }],
    });
  });

  it('returns compile errors and crashes as HTTP 200 with a status', async () => {
    const outcomes: RawExecution[] = [
      rawExecution(report({ compile: { code: 1, ms: 700, err: 'Main.java:1: error: class expected\n' } })),
      rawExecution(report({ compile: { code: 0 }, run: { code: 1, err: 'Exception in thread "main"\n' } })),
      rawExecution(new Uint8Array(0), { deadlineExceeded: true }),
      rawExecution(new Uint8Array(0), { oomKilled: true }),
      rawExecution(report({ compile: { code: 0 }, run: { code: 0, outCut: true } })),
      rawExecution(Buffer.from('not a report')),
    ];
    const runner = fakeRunner(() => outcomes.shift() as RawExecution);
    const target = await start({ runner, env: { RATE_LIMIT_BURST: '50' } });
    const java = validRequest({ language: 'java', files: [{ path: 'Main.java', content: 'class Main {}' }] });

    const statuses: string[] = [];
    for (let i = 0; i < 6; i += 1) {
      const response = await post(target, java);
      expect(response.status).toBe(200);
      const result = executionResultSchema.parse(response.json());
      statuses.push(result.status);
      if (i === 0) {
        expect(result.exitCode).toBeNull();
        expect(result.compile).toEqual({
          stdout: '',
          stderr: 'Main.java:1: error: class expected\n',
          exitCode: 1,
          durationMs: 700,
        });
      }
    }
    expect(statuses).toEqual([
      'compile_error',
      'runtime_error',
      'timeout',
      'memory_limit',
      'output_limit',
      'internal_error',
    ]);
  });

  it('applies the adapter normalizeResult hook', async () => {
    const runner = fakeRunner(() =>
      rawExecution(report({ run: { code: 1, err: 'File "/workspace/main.py", line 1\n' } })),
    );
    const target = await start({ runner });
    const result = executionResultSchema.parse((await post(target, validRequest())).json());
    expect(result.stderr).toBe('File "main.py", line 1\n');
  });

  it('resolves the entry file: explicit, default name, or the only file', async () => {
    const runner = fakeRunner();
    const target = await start({ runner, env: { RATE_LIMIT_BURST: '50' } });
    const files = [
      { path: 'util.py', content: '' },
      { path: 'main.py', content: '' },
    ];
    await post(target, validRequest({ files }));
    await post(target, validRequest({ files, entry: 'util.py' }));
    await post(target, validRequest({ files: [{ path: 'solo.py', content: '' }] }));
    expect(runner.jobs.map((job) => job.entry)).toEqual(['main.py', 'util.py', 'solo.py']);

    const ambiguous = await post(
      target,
      validRequest({ files: [{ path: 'a.py', content: '' }, { path: 'b.py', content: '' }] }),
    );
    expect(ambiguous.status).toBe(400);
    expect(apiError(ambiguous).message).toContain('entry is required');
  });

  describe('validation', () => {
    it.each([
      ['path traversal', validRequest({ files: [{ path: '../../etc/passwd', content: '' }] })],
      ['absolute path', validRequest({ files: [{ path: '/etc/passwd', content: '' }] })],
      ['backslash path', validRequest({ files: [{ path: 'a\\b.py', content: '' }] })],
      ['reserved .nx path', validRequest({ files: [{ path: '.nx/stdin', content: '' }] })],
      ['shell metacharacters in a path', validRequest({ files: [{ path: 'a;id.py', content: '' }] })],
      ['option-like path', validRequest({ files: [{ path: '-rf', content: '' }] })],
      ['no files', validRequest({ files: [] })],
      ['too many files', validRequest({ files: Array.from({ length: 21 }, (_, i) => ({ path: `f${i}.py`, content: '' })) })],
      ['duplicate files', validRequest({ files: [{ path: 'a.py', content: '' }, { path: 'a.py', content: '' }] })],
      ['entry not among files', validRequest({ entry: 'other.py' })],
      ['unknown property', validRequest({ image: 'evil:latest' })],
      ['missing language', { files: [{ path: 'main.py', content: '' }] }],
      ['wrong types', { language: 'python', files: 'main.py' }],
      ['a JSON array', []],
      ['a JSON string', 'python'],
      ['null', null],
    ])('rejects %s with 400 invalid_request and never reaches the runner', async (_name, body) => {
      const runner = fakeRunner();
      const target = await start({ runner });
      const response = await target.send({
        method: 'POST',
        path: '/v1/executions',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      expect(response.status).toBe(400);
      expect(apiError(response).code).toBe('invalid_request');
      expect(runner.jobs).toHaveLength(0);
    });

    it('rejects malformed JSON', async () => {
      const target = await start();
      const response = await target.send({
        method: 'POST',
        path: '/v1/executions',
        headers: { 'content-type': 'application/json' },
        body: '{"language": "python", ',
      });
      expect(response.status).toBe(400);
      expect(apiError(response).message).toContain('not valid JSON');
    });

    it('requires Content-Type: application/json (which also forces a CORS preflight)', async () => {
      const runner = fakeRunner();
      const target = await start({ runner });
      for (const contentType of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data']) {
        const response = await target.send({
          method: 'POST',
          path: '/v1/executions',
          headers: { 'content-type': contentType },
          body: JSON.stringify(validRequest()),
        });
        expect(response.status).toBe(415);
        expect(apiError(response).code).toBe('invalid_request');
      }
      const withCharset = await target.send({
        method: 'POST',
        path: '/v1/executions',
        headers: { 'content-type': 'application/json; charset=utf-8' },
        body: JSON.stringify(validRequest()),
      });
      expect(withCharset.status).toBe(200);
      expect(runner.jobs).toHaveLength(1);
    });

    it('rejects an unsupported language with unsupported_language', async () => {
      const runner = fakeRunner();
      const target = await start({ runner });
      const response = await post(target, validRequest({ language: 'cobol' }));
      expect(response.status).toBe(400);
      expect(apiError(response)).toMatchObject({ code: 'unsupported_language' });
      expect(runner.jobs).toHaveLength(0);
    });

    it('applies the adapter\'s own validation (Java entry must name a class)', async () => {
      const runner = fakeRunner();
      const target = await start({ runner });
      const response = await post(
        target,
        validRequest({ language: 'java', files: [{ path: 'my-app/Main.java', content: '' }] }),
      );
      expect(response.status).toBe(400);
      expect(apiError(response).message).toContain('entry file');
      expect(runner.jobs).toHaveLength(0);
    });

    it('does not echo file contents in validation errors', async () => {
      const target = await start();
      const secret = 'SECRET-SOURCE-CODE-1234';
      const response = await post(target, validRequest({ files: [{ path: '../x.py', content: secret }], stdin: secret }));
      expect(response.status).toBe(400);
      expect(response.text).not.toContain(secret);
    });
  });

  describe('payload limits', () => {
    it('413 when Content-Length exceeds the body cap (nothing is read)', async () => {
      const runner = fakeRunner();
      const target = await start({ runner });
      // Only the headers are sent. The gateway refuses on the declared length and closes without
      // reading, so a client still writing a large body would race that close (a reset can arrive
      // before the 413 does), which made this test fail now and then on a busy machine.
      const response = await target.send({
        method: 'POST',
        path: '/v1/executions',
        headers: { 'content-type': 'application/json', 'content-length': String(MAX_REQUEST_BODY_BYTES + 1) },
      });
      expect(response.status).toBe(413);
      expect(apiError(response).code).toBe('payload_too_large');
      expect(response.headers.connection).toBe('close');
      expect(runner.jobs).toHaveLength(0);
    });

    it('413 while streaming a chunked body with no Content-Length', async () => {
      const runner = fakeRunner();
      const target = await start({ runner });
      const response = await target.send({
        method: 'POST',
        path: '/v1/executions',
        headers: { 'content-type': 'application/json' },
        body: Buffer.alloc(MAX_REQUEST_BODY_BYTES * 2, 0x20),
        chunked: true,
      });
      expect(response.status).toBe(413);
      expect(apiError(response).code).toBe('payload_too_large');
      expect(runner.jobs).toHaveLength(0);
    });

    it('413 when the sources exceed the content limit although the body fits', async () => {
      const runner = fakeRunner();
      const target = await start({ runner });
      const response = await post(
        target,
        validRequest({ files: [{ path: 'main.py', content: 'x'.repeat(MAX_TOTAL_SOURCE_BYTES + 1) }] }),
      );
      expect(response.status).toBe(413);
      expect(apiError(response).code).toBe('payload_too_large');
      expect(runner.jobs).toHaveLength(0);
    });

    it('accepts sources right at the limit', async () => {
      const target = await start();
      const response = await post(
        target,
        validRequest({ files: [{ path: 'main.py', content: 'x'.repeat(MAX_TOTAL_SOURCE_BYTES) }] }),
      );
      expect(response.status).toBe(200);
    });
  });

  describe('rate limiting', () => {
    it('answers 429 with Retry-After once the burst is spent, per client', async () => {
      let time = 1_000_000;
      const runner = fakeRunner();
      const target = await start({
        runner,
        now: () => time,
        env: { RATE_LIMIT_BURST: '2', RATE_LIMIT_PER_MIN: '6' },
      });
      expect((await post(target, validRequest())).status).toBe(200);
      expect((await post(target, validRequest())).status).toBe(200);

      const limited = await post(target, validRequest());
      expect(limited.status).toBe(429);
      expect(limited.headers['retry-after']).toBe('10');
      expect(apiError(limited)).toMatchObject({ code: 'rate_limited', retryAfterSeconds: 10 });
      expect(runner.jobs).toHaveLength(2);

      time += 10_000; // one token refilled
      expect((await post(target, validRequest())).status).toBe(200);
      expect((await post(target, validRequest())).status).toBe(429);
    });

    it('charges invalid requests too, and does not limit health checks', async () => {
      const target = await start({ env: { RATE_LIMIT_BURST: '1' } });
      expect((await post(target, { nonsense: true })).status).toBe(400);
      expect((await post(target, validRequest())).status).toBe(429);
      for (let i = 0; i < 5; i += 1) expect((await target.send({ path: '/healthz' })).status).toBe(200);
    });

    it('keys on the first X-Forwarded-For hop only when TRUST_PROXY is on', async () => {
      const trusting = await start({ env: { RATE_LIMIT_BURST: '1', TRUST_PROXY: 'true' } });
      expect((await post(trusting, validRequest(), { 'x-forwarded-for': '203.0.113.7, 10.0.0.1' })).status).toBe(200);
      expect((await post(trusting, validRequest(), { 'x-forwarded-for': '203.0.113.7, 10.0.0.2' })).status).toBe(429);
      expect((await post(trusting, validRequest(), { 'x-forwarded-for': '198.51.100.9' })).status).toBe(200);
      await trusting.close();

      // Without TRUST_PROXY the header is ignored: spoofing it buys nothing.
      const direct = await start({ env: { RATE_LIMIT_BURST: '1' } });
      expect((await post(direct, validRequest(), { 'x-forwarded-for': '203.0.113.7' })).status).toBe(200);
      expect((await post(direct, validRequest(), { 'x-forwarded-for': '198.51.100.9' })).status).toBe(429);
    });
  });

  describe('concurrency and queueing', () => {
    it('503 busy with Retry-After when the queue is full', async () => {
      const hold = gate();
      const runner = fakeRunner(async () => {
        await hold.promise;
        return rawExecution(report({ run: { code: 0, out: 'done' } }));
      });
      const target = await start({
        runner,
        env: { MAX_CONCURRENT: '1', MAX_QUEUE: '1', QUEUE_WAIT_MS: '10000', RATE_LIMIT_BURST: '50' },
      });

      const running = post(target, validRequest());
      await until(() => target.app.semaphore.stats().active === 1);
      const queued = post(target, validRequest());
      await until(() => target.app.semaphore.stats().queued === 1);

      const rejected = await post(target, validRequest());
      expect(rejected.status).toBe(503);
      expect(rejected.headers['retry-after']).toBe('2');
      expect(apiError(rejected)).toMatchObject({ code: 'busy', retryAfterSeconds: 2 });
      expect(runner.jobs).toHaveLength(1);

      hold.open();
      expect((await running).status).toBe(200);
      expect((await queued).status).toBe(200);
      expect(runner.jobs).toHaveLength(2);
    });

    it('503 busy when the wait for a slot exceeds QUEUE_WAIT_MS', async () => {
      const hold = gate();
      const runner = fakeRunner(async () => {
        await hold.promise;
        return rawExecution(report({ run: { code: 0 } }));
      });
      const target = await start({
        runner,
        env: { MAX_CONCURRENT: '1', MAX_QUEUE: '5', QUEUE_WAIT_MS: '40', RATE_LIMIT_BURST: '50' },
      });
      const running = post(target, validRequest());
      await until(() => target.app.semaphore.stats().active === 1);

      const timedOut = await post(target, validRequest());
      expect(timedOut.status).toBe(503);
      expect(apiError(timedOut)).toMatchObject({ code: 'busy', retryAfterSeconds: 5 });
      expect(timedOut.headers['retry-after']).toBe('5');
      expect(target.app.semaphore.stats().queued).toBe(0);

      hold.open();
      expect((await running).status).toBe(200);
    });

    it('never runs more than MAX_CONCURRENT executions at once', async () => {
      let active = 0;
      let peak = 0;
      const runner = fakeRunner(async () => {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise((resolve) => setTimeout(resolve, 15));
        active -= 1;
        return rawExecution(report({ run: { code: 0 } }));
      });
      const target = await start({
        runner,
        env: { MAX_CONCURRENT: '2', MAX_QUEUE: '20', RATE_LIMIT_BURST: '50' },
      });
      const responses = await Promise.all(Array.from({ length: 8 }, () => post(target, validRequest())));
      expect(responses.every((response) => response.status === 200)).toBe(true);
      expect(peak).toBe(2);
    });

    it('frees the slot when the runner fails', async () => {
      let calls = 0;
      const runner = fakeRunner(() => {
        calls += 1;
        if (calls === 1) throw new Error('kaboom');
        return rawExecution(report({ run: { code: 0 } }));
      });
      const target = await start({ runner, env: { MAX_CONCURRENT: '1', MAX_QUEUE: '0' } });
      const failed = await post(target, validRequest());
      expect(failed.status).toBe(500);
      expect(apiError(failed)).toEqual({ code: 'internal_error', message: 'internal error' });
      expect(failed.text).not.toContain('kaboom');
      expect((await post(target, validRequest())).status).toBe(200);
    });

    it('rejects queued requests with a retryable 503 when shutdown begins; running ones finish', async () => {
      const hold = gate();
      const runner = fakeRunner(async () => {
        await hold.promise;
        return rawExecution(report({ run: { code: 0, out: 'finished' } }));
      });
      const target = await start({ runner, env: { MAX_CONCURRENT: '1', MAX_QUEUE: '5', RATE_LIMIT_BURST: '50' } });
      const running = post(target, validRequest());
      await until(() => target.app.semaphore.stats().active === 1);
      const queued = post(target, validRequest());
      await until(() => target.app.semaphore.stats().queued === 1);

      target.app.beginShutdown();
      const rejected = await queued;
      expect(rejected.status).toBe(503);
      expect(apiError(rejected).code).toBe('busy');
      expect((await post(target, validRequest())).status).toBe(503);

      let drained = false;
      void target.app.drained().then(() => {
        drained = true;
      });
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(drained).toBe(false);
      hold.open();
      const finished = await running;
      expect(finished.status).toBe(200);
      expect(executionResultSchema.parse(finished.json()).stdout).toBe('finished');
      await until(() => drained);
    });

    it('aborts the job when the client disconnects mid-execution', async () => {
      const seen = gate();
      let aborted = false;
      const runner = fakeRunner(
        (job) =>
          new Promise<RawExecution>((_resolve, reject) => {
            job.signal?.addEventListener('abort', () => {
              aborted = true;
              reject(new Error('aborted by test runner'));
            });
            seen.open();
          }),
      );
      const target = await start({ runner });
      const { request } = await import('node:http');
      const req = request({
        host: '127.0.0.1',
        port: target.port,
        method: 'POST',
        path: '/v1/executions',
        headers: { 'content-type': 'application/json' },
        agent: false,
      });
      req.on('error', () => undefined);
      req.end(JSON.stringify(validRequest()));
      await seen.promise;
      req.destroy();
      await until(() => aborted);
      await until(() => target.app.semaphore.stats().active === 0);
    });
  });

  describe('runner failures', () => {
    it('503 runtime_unavailable with the disabled runner (the default)', async () => {
      const target = await start({ runner: createDisabledRunner() });
      const response = await post(target, validRequest());
      expect(response.status).toBe(503);
      expect(apiError(response).code).toBe('runtime_unavailable');
      // Validation still happens first: a bad request is a 400, not a 503.
      expect((await post(target, validRequest({ language: 'cobol' }))).status).toBe(400);
    });

    it('maps RunnerError codes to HTTP', async () => {
      const errors = [
        new RunnerError('busy', 'no sandbox capacity available', 5),
        new RunnerError('runtime_unavailable', 'the sandbox could not be created'),
        new RunnerError('internal_error', 'secret internal detail'),
      ];
      const runner = fakeRunner(() => {
        throw errors.shift() as RunnerError;
      });
      const target = await start({ runner, env: { RATE_LIMIT_BURST: '50' } });

      const busy = await post(target, validRequest());
      expect(busy.status).toBe(503);
      expect(busy.headers['retry-after']).toBe('5');
      expect(apiError(busy)).toMatchObject({ code: 'busy', retryAfterSeconds: 5 });

      const unavailable = await post(target, validRequest());
      expect(unavailable.status).toBe(503);
      expect(apiError(unavailable).code).toBe('runtime_unavailable');
      expect(unavailable.headers['retry-after']).toBeUndefined();

      const internal = await post(target, validRequest());
      expect(internal.status).toBe(500);
      expect(internal.text).not.toContain('secret internal detail');
    });
  });
});

describe('CORS', () => {
  const env = { ALLOWED_ORIGINS: 'https://nexora.example,https://staging.nexora.example' };

  it('echoes an allowed origin and exposes Retry-After', async () => {
    const target = await start({ env });
    const response = await post(target, validRequest(), { origin: 'https://nexora.example' });
    expect(response.status).toBe(200);
    expect(response.headers['access-control-allow-origin']).toBe('https://nexora.example');
    expect(response.headers['access-control-expose-headers']).toContain('Retry-After');
    expect(response.headers.vary).toContain('Origin');
    expect(response.headers['access-control-allow-credentials']).toBeUndefined();
  });

  it('answers an allowed preflight with 204 and the allowed methods/headers', async () => {
    const target = await start({ env });
    const response = await target.send({
      method: 'OPTIONS',
      path: '/v1/executions',
      headers: {
        origin: 'https://staging.nexora.example',
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'content-type',
      },
    });
    expect(response.status).toBe(204);
    expect(response.text).toBe('');
    expect(response.headers['access-control-allow-origin']).toBe('https://staging.nexora.example');
    expect(response.headers['access-control-allow-methods']).toContain('POST');
    expect(response.headers['access-control-allow-headers']?.toLowerCase()).toContain('content-type');
    expect(response.headers['access-control-max-age']).toBe('600');
  });

  it('refuses the preflight of a disallowed origin and sends it no CORS headers', async () => {
    const runner = fakeRunner();
    const target = await start({ env, runner });
    for (const origin of ['https://evil.example', 'http://nexora.example', 'https://nexora.example.evil.test', 'null']) {
      const preflight = await target.send({
        method: 'OPTIONS',
        path: '/v1/executions',
        headers: { origin, 'access-control-request-method': 'POST' },
      });
      expect(preflight.status, origin).toBe(403);
      expect(preflight.headers['access-control-allow-origin']).toBeUndefined();
      expect(preflight.headers['access-control-allow-methods']).toBeUndefined();

      const simple = await target.send({ path: '/v1/runtimes', headers: { origin } });
      expect(simple.headers['access-control-allow-origin']).toBeUndefined();
    }
    expect(runner.jobs).toHaveLength(0);
  });

  it('allows no cross-origin browser access by default', async () => {
    const target = await start();
    const preflight = await target.send({
      method: 'OPTIONS',
      path: '/v1/executions',
      headers: { origin: 'https://nexora.example', 'access-control-request-method': 'POST' },
    });
    expect(preflight.status).toBe(403);
    // Requests without an Origin header (same-origin GETs, curl) are unaffected.
    expect((await target.send({ path: '/v1/runtimes' })).status).toBe(200);
  });

  it('uses a wildcard only when configured as exactly "*"', async () => {
    const target = await start({ env: { ALLOWED_ORIGINS: '*' } });
    const response = await target.send({ path: '/v1/runtimes', headers: { origin: 'https://anywhere.example' } });
    expect(response.headers['access-control-allow-origin']).toBe('*');
  });
});

describe('statelessness', () => {
  it('two independent app instances serve the same request identically', async () => {
    const make = () => fakeRunner(() => rawExecution(report({ run: { code: 0, out: 'same\n' } })));
    const first = await startTestServer({ runner: make(), newExecutionId: () => 'fixed' });
    const second = await startTestServer({ runner: make(), newExecutionId: () => 'fixed' });
    try {
      const [a, b] = await Promise.all([post(first, validRequest()), post(second, validRequest())]);
      expect(a.status).toBe(200);
      expect(a.json()).toEqual(b.json());
    } finally {
      await first.close();
      await second.close();
    }
  });

  it('works with a custom registry (languages are data, not code paths)', async () => {
    const runner = fakeRunner();
    const target = await start({ runner, registry: createRegistry([pythonAdapter]) });
    expect((await post(target, validRequest())).status).toBe(200);
    const java = await post(target, validRequest({ language: 'java', files: [{ path: 'Main.java', content: '' }] }));
    expect(apiError(java).code).toBe('unsupported_language');
  });
});
