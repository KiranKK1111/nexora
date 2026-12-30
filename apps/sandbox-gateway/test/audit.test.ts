import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { createAuditor } from '../src/audit';
import { createLogger } from '../src/log';
import { createDisabledRunner } from '../src/runners/disabledRunner';
import { createRunner } from '../src/runners/index';
import { testConfig } from './helpers/fixtures';
import { fakeRunner, startTestServer, validRequest } from './helpers/http';
import type { TestServer } from './helpers/http';
import { rawExecution, report } from './helpers/report';

let server: TestServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

describe('auditor', () => {
  it('hashes client addresses with a per-process salt', () => {
    const one = createAuditor({ sink: () => undefined });
    const two = createAuditor({ sink: () => undefined });
    const hash = one.hashClient('203.0.113.7');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain('203.0.113.7');
    expect(one.hashClient('203.0.113.7')).toBe(hash); // stable within a process
    expect(one.hashClient('203.0.113.8')).not.toBe(hash);
    expect(two.hashClient('203.0.113.7')).not.toBe(hash); // different salt, different hash
  });

  it('writes one JSON line per record and nothing when disabled', () => {
    const lines: string[] = [];
    const auditor = createAuditor({ sink: (line) => lines.push(line), now: () => 1_700_000_000_000 });
    auditor.record({ requestId: 'r1', client: 'abc', outcome: 'rejected', errorCode: 'rate_limited', totalMs: 1 });
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain('\n');
    expect(JSON.parse(lines[0] ?? '')).toEqual({
      time: '2023-11-14T22:13:20.000Z',
      type: 'audit',
      event: 'execution',
      requestId: 'r1',
      client: 'abc',
      outcome: 'rejected',
      errorCode: 'rate_limited',
      totalMs: 1,
    });

    const silent = createAuditor({ sink: (line) => lines.push(line), enabled: false });
    silent.record({ requestId: 'r2', client: 'abc', outcome: 'rejected', totalMs: 1 });
    expect(lines).toHaveLength(1);
  });
});

describe('audit trail of executions', () => {
  const SOURCE = 'print("AUDIT-SECRET-SOURCE")\n';
  const STDIN = 'AUDIT-SECRET-STDIN';
  const OUTPUT = 'AUDIT-SECRET-OUTPUT\n';

  it('records metadata for a successful execution — and never code, stdin or output', async () => {
    const logLines: string[] = [];
    const runner = fakeRunner(() =>
      rawExecution(report({ run: { code: 0, ms: 33, out: OUTPUT, err: OUTPUT }, scriptErr: 'AUDIT-SECRET-DIAG' })),
    );
    server = await startTestServer({
      runner,
      newExecutionId: () => 'exec42',
      env: { LOG_LEVEL: 'info' },
      logger: createLogger('info', (line) => logLines.push(line)),
    });
    const response = await server.send({
      method: 'POST',
      path: '/v1/executions',
      headers: { 'x-request-id': 'req-7' },
      body: validRequest({ files: [{ path: 'main.py', content: SOURCE }], stdin: STDIN }),
    });
    expect(response.status).toBe(200);

    expect(server.auditLines).toHaveLength(1);
    const entry = server.auditLines[0] ?? {};
    expect(entry).toMatchObject({
      type: 'audit',
      event: 'execution',
      requestId: 'req-7',
      executionId: 'exec42',
      language: 'python',
      sourceBytes: Buffer.byteLength(SOURCE),
      fileCount: 1,
      outcome: 'executed',
      status: 'success',
      queueWaitMs: 0,
      runMs: 33,
    });
    expect(typeof entry.time).toBe('string');
    expect(typeof entry.totalMs).toBe('number');
    expect(entry.client).toMatch(/^[0-9a-f]{64}$/);

    const everything = JSON.stringify(server.auditLines) + logLines.join('\n');
    for (const secret of ['AUDIT-SECRET-SOURCE', STDIN, 'AUDIT-SECRET-OUTPUT', 'AUDIT-SECRET-DIAG', '127.0.0.1']) {
      expect(everything).not.toContain(secret);
    }
    // The audit entry has no field that could hold program data.
    expect(Object.keys(entry).sort()).toEqual(
      [
        'client',
        'event',
        'executionId',
        'fileCount',
        'language',
        'outcome',
        'queueWaitMs',
        'requestId',
        'runMs',
        'sourceBytes',
        'status',
        'time',
        'totalMs',
        'type',
      ].sort(),
    );
  });

  it('records rejections and failures with their error code', async () => {
    const target = await startTestServer({
      runner: createDisabledRunner(),
      env: { LOG_LEVEL: 'info', RATE_LIMIT_BURST: '3' },
    });
    server = target;
    const post = (body: unknown) => target.send({ method: 'POST', path: '/v1/executions', body });
    await post(validRequest({ language: 'cobol' }));
    await post(validRequest({ files: [{ path: '../x', content: SOURCE }] }));
    await post(validRequest()); // disabled runner
    await post(validRequest()); // rate limited
    expect(target.auditLines.map((line) => [line.outcome, line.errorCode])).toEqual([
      ['rejected', 'unsupported_language'],
      ['rejected', 'invalid_request'],
      ['failed', 'runtime_unavailable'],
      ['rejected', 'rate_limited'],
    ]);
    expect(JSON.stringify(target.auditLines)).not.toContain('AUDIT-SECRET');
  });

  it('logs supervisor diagnostics only at debug level and only for internal errors', async () => {
    const run = async (level: 'info' | 'debug', code: number) => {
      const lines: string[] = [];
      const target = await startTestServer({
        runner: fakeRunner(() =>
          rawExecution(report({ unpackCode: code, run: { code: 0 }, scriptErr: 'tar: unexpected end of file' })),
        ),
        env: { LOG_LEVEL: level },
        logger: createLogger(level, (line) => lines.push(line)),
      });
      await target.send({ method: 'POST', path: '/v1/executions', body: validRequest() });
      await target.close();
      return lines.join('\n');
    };
    expect(await run('info', 2)).not.toContain('unexpected end of file');
    expect(await run('debug', 0)).not.toContain('unexpected end of file'); // success: nothing to diagnose
    expect(await run('debug', 2)).toContain('unexpected end of file');
  });
});

describe('isolation guards', () => {
  const srcDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
  const sources = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const full = join(dir, name);
      return statSync(full).isDirectory() ? sources(full) : full.endsWith('.ts') ? [full] : [];
    });
  const files = sources(srcDir).map((file) => ({
    name: relative(srcDir, file).replace(/\\/g, '/'),
    text: readFileSync(file, 'utf8'),
  }));

  it('finds the source tree', () => {
    expect(files.length).toBeGreaterThan(15);
  });

  it('nothing under src/ imports test code (the local shell runner cannot be bundled)', () => {
    for (const { name, text } of files) {
      expect(text, name).not.toMatch(/from\s+['"][^'"]*test\//);
      expect(text, name).not.toMatch(/localShellRunner/i);
    }
  });

  it('only the Docker runner starts processes, and never through a shell', () => {
    const spawners = files.filter(({ text }) => /node:child_process/.test(text)).map(({ name }) => name);
    expect(spawners).toEqual(['runners/dockerRunner.ts']);
    for (const { name, text } of files) {
      expect(text, name).not.toMatch(/\bexecSync\b|\bexecFile|\bspawnSync\b|\bfork\(/);
      expect(text, name).not.toMatch(/shell:\s*true/);
      expect(text, name).not.toMatch(/\beval\(|new Function\(|node:vm|node:worker_threads/);
    }
  });

  it('createRunner maps each RUNNER value to its runner and nothing else', () => {
    const logger = createLogger('silent');
    expect(createRunner(testConfig(), logger).kind).toBe('disabled');
    expect(createRunner(testConfig({ RUNNER: 'docker' }), logger).kind).toBe('docker');
    expect(
      createRunner(testConfig({ RUNNER: 'kubernetes', KUBERNETES_SERVICE_HOST: '10.96.0.1' }), logger).kind,
    ).toBe('kubernetes');
  });

  it('the disabled runner refuses to execute and is never ready', async () => {
    const runner = createDisabledRunner();
    expect(await runner.ready()).toBe(false);
    await expect(runner.execute({} as never)).rejects.toMatchObject({ code: 'runtime_unavailable' });
  });
});
