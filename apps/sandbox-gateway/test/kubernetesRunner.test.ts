import { javaAdapter } from '@nexora/runtime-contracts';
import { describe, expect, it } from 'vitest';
import type { KubeFetch, KubeFetchInit } from '../src/runners/kubeClient';
import type { KubeManifestConfig } from '../src/runners/kubeManifest';
import {
  buildConfigMapManifest,
  buildJobManifest,
  createKubernetesRunner,
  viewPod,
} from '../src/runners/kubernetesRunner';
import { ExecutionAbortedError } from '../src/runners/runner';
import { prepareJob } from '../src/sandbox/prepare';
import { interpretExecution } from '../src/sandbox/report';
import { makeJob } from './helpers/fixtures';

const ID = 'a1b2c3d4e5f6a7b8c9d0';
const NAME = `nx-${ID}`;
const NS = 'nexora-sandbox';

const javaJob = () =>
  makeJob({
    id: ID,
    adapter: javaAdapter,
    files: [{ path: 'Main.java', content: 'class Main {}' }],
    entry: 'Main.java',
    stdin: 'input',
  });

const prepare = () =>
  prepareJob(javaJob(), { source: { kind: 'file', path: '/nx/input/workspace.tar' }, encoding: 'base64' });

const manifestConfig = (overrides: Partial<KubeManifestConfig> = {}): KubeManifestConfig => ({
  namespace: NS,
  imagePullPolicy: 'IfNotPresent',
  workspaceMedium: 'memory',
  startTimeoutMs: 30_000,
  ...overrides,
});

// Loose view of the manifest for assertions.
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

describe('buildJobManifest', () => {
  const prepared = prepare();
  const job = buildJobManifest(prepared, manifestConfig()) as Any;
  const pod = job.spec.template.spec;
  const container = pod.containers[0];

  it('is a batch/v1 Job in the sandbox namespace with the identifying labels', () => {
    expect(job.apiVersion).toBe('batch/v1');
    expect(job.kind).toBe('Job');
    expect(job.metadata.name).toBe(NAME);
    expect(job.metadata.namespace).toBe(NS);
    for (const labels of [job.metadata.labels, job.spec.template.metadata.labels]) {
      expect(labels['app.kubernetes.io/name']).toBe('nexora-sandbox-job');
      expect(labels['nexora.dev/execution-id']).toBe(ID);
      expect(labels['nexora.dev/language']).toBe('java');
    }
  });

  it('runs once, never retries, and is bounded in time', () => {
    expect(job.spec.backoffLimit).toBe(0);
    expect(job.spec.completions).toBe(1);
    expect(job.spec.parallelism).toBe(1);
    expect(pod.restartPolicy).toBe('Never');
    expect(job.spec.ttlSecondsAfterFinished).toBe(60);
    // start allowance (30 s) + compile (30 s) + run (10 s) + grace (5 s) + margin (5 s)
    expect(job.spec.activeDeadlineSeconds).toBe(80);
    expect(pod.terminationGracePeriodSeconds).toBe(0);
  });

  it('gives the pod no credentials and no view of the cluster or host', () => {
    expect(pod.automountServiceAccountToken).toBe(false);
    expect(pod.enableServiceLinks).toBe(false);
    expect(pod.hostNetwork).toBe(false);
    expect(pod.hostPID).toBe(false);
    expect(pod.hostIPC).toBe(false);
    expect(pod.shareProcessNamespace).toBe(false);
    expect(pod.serviceAccountName).toBeUndefined();
    expect(JSON.stringify(job)).not.toContain('hostPath');
    expect(JSON.stringify(job)).not.toContain('secret');
  });

  it('sets the pod security context', () => {
    expect(pod.securityContext).toEqual({
      runAsNonRoot: true,
      runAsUser: 65534,
      runAsGroup: 65534,
      fsGroup: 65534,
      seccompProfile: { type: 'RuntimeDefault' },
    });
  });

  it('sets the container security context', () => {
    expect(container.securityContext).toEqual({
      allowPrivilegeEscalation: false,
      readOnlyRootFilesystem: true,
      privileged: false,
      capabilities: { drop: ['ALL'] },
    });
    expect(container.securityContext.capabilities.add).toBeUndefined();
  });

  it('sets equal resource requests and limits for cpu, memory and ephemeral storage', () => {
    const expected = { cpu: '1000m', memory: '512Mi', 'ephemeral-storage': '32Mi' };
    expect(container.resources.requests).toEqual(expected);
    expect(container.resources.limits).toEqual(expected);
  });

  it('runs the supervisor script as the container command, replacing the image entrypoint', () => {
    expect(pod.containers).toHaveLength(1);
    expect(pod.initContainers).toBeUndefined();
    expect(container.name).toBe('sandbox');
    expect(container.image).toBe('eclipse-temurin:25-jdk-alpine');
    expect(container.imagePullPolicy).toBe('IfNotPresent');
    expect(container.command).toEqual(['sh', '-c', prepared.script]);
    expect(container.args).toBeUndefined();
    expect(container.workingDir).toBe('/workspace');
    expect(container.env).toEqual([{ name: 'HOME', value: '/tmp' }]);
    expect(prepared.script).toContain("tar -xf '/nx/input/workspace.tar'");
    expect(prepared.script).toContain('nx_val format base64');
  });

  it('mounts a size-limited in-memory workspace, a small /tmp and the read-only archive', () => {
    expect(container.volumeMounts).toEqual([
      { name: 'workspace', mountPath: '/workspace' },
      { name: 'tmp', mountPath: '/tmp' },
      { name: 'input', mountPath: '/nx/input', readOnly: true },
    ]);
    expect(pod.volumes).toEqual([
      { name: 'workspace', emptyDir: { sizeLimit: '64Mi', medium: 'Memory' } },
      { name: 'tmp', emptyDir: { sizeLimit: '16Mi', medium: 'Memory' } },
      { name: 'input', configMap: { name: NAME, defaultMode: 0o444 } },
    ]);
  });

  it('omits runtimeClassName unless configured', () => {
    expect('runtimeClassName' in pod).toBe(false);
    const sandboxed = buildJobManifest(prepared, manifestConfig({ runtimeClass: 'gvisor' })) as Any;
    expect(sandboxed.spec.template.spec.runtimeClassName).toBe('gvisor');
  });

  it('with a disk-backed workspace drops medium and budgets ephemeral storage for it', () => {
    const disk = buildJobManifest(prepared, manifestConfig({ workspaceMedium: 'disk' })) as Any;
    const spec = disk.spec.template.spec;
    expect(spec.volumes[0]).toEqual({ name: 'workspace', emptyDir: { sizeLimit: '64Mi' } });
    expect(spec.containers[0].resources.limits['ephemeral-storage']).toBe('112Mi'); // 32 + 64 + 16
  });

  it('honours the pull policy and scales the deadline with the start allowance', () => {
    const custom = buildJobManifest(prepared, manifestConfig({ imagePullPolicy: 'Never', startTimeoutMs: 5_000 })) as Any;
    expect(custom.spec.template.spec.containers[0].imagePullPolicy).toBe('Never');
    expect(custom.spec.activeDeadlineSeconds).toBe(55);
  });
});

describe('buildConfigMapManifest', () => {
  it('carries the archive as immutable binaryData', () => {
    const prepared = prepare();
    const configMap = buildConfigMapManifest(prepared, manifestConfig()) as Any;
    expect(configMap.kind).toBe('ConfigMap');
    expect(configMap.metadata).toMatchObject({ name: NAME, namespace: NS });
    expect(configMap.metadata.labels['nexora.dev/execution-id']).toBe(ID);
    expect(configMap.immutable).toBe(true);
    expect(Object.keys(configMap.binaryData)).toEqual(['workspace.tar']);
    expect(Buffer.from(configMap.binaryData['workspace.tar'], 'base64').equals(prepared.archive)).toBe(true);
    expect(configMap.data).toBeUndefined();
  });
});

describe('viewPod', () => {
  it('extracts the fields the runner acts on and tolerates junk', () => {
    expect(viewPod(null)).toBeNull();
    expect(viewPod({ metadata: {} })).toBeNull();
    expect(viewPod({ metadata: { name: 'p' } })).toEqual({
      name: 'p',
      phase: 'Unknown',
      reason: undefined,
      waitingReason: undefined,
      running: false,
      terminated: undefined,
    });
    expect(
      viewPod({
        metadata: { name: 'p' },
        status: {
          phase: 'Failed',
          containerStatuses: [
            { name: 'other', state: { running: {} } },
            { name: 'sandbox', state: { terminated: { exitCode: 137, reason: 'OOMKilled' } } },
          ],
        },
      }),
    ).toMatchObject({ phase: 'Failed', running: false, terminated: { exitCode: 137, reason: 'OOMKilled' } });
  });
});

// --- a scripted Kubernetes API ----------------------------------------------

interface Call {
  method: string;
  path: string;
  headers: Readonly<Record<string, string>>;
  body: Any;
}

type Reply = { status: number; body?: unknown } | Error;

function podObject(state: Record<string, unknown>, phase = 'Running', extra: Record<string, unknown> = {}) {
  return {
    metadata: { name: `${NAME}-x7k2p` },
    status: { phase, ...extra, containerStatuses: [{ name: 'sandbox', state }] },
  };
}

const podList = (...items: unknown[]) => ({ status: 200, body: { kind: 'PodList', items } });

function fakeApi(handlers: {
  createConfigMap?: () => Reply;
  createJob?: () => Reply;
  patchConfigMap?: () => Reply;
  listPods?: (call: number) => Reply;
  log?: () => Reply;
  deleteJob?: () => Reply;
  deleteConfigMap?: () => Reply;
}) {
  const calls: Call[] = [];
  let listCount = 0;

  const route = (method: string, path: string): Reply => {
    if (method === 'POST' && path === `/api/v1/namespaces/${NS}/configmaps`) {
      return handlers.createConfigMap?.() ?? { status: 201, body: {} };
    }
    if (method === 'POST' && path === `/apis/batch/v1/namespaces/${NS}/jobs`) {
      return handlers.createJob?.() ?? { status: 201, body: { metadata: { name: NAME, uid: 'job-uid-1' } } };
    }
    if (method === 'PATCH' && path === `/api/v1/namespaces/${NS}/configmaps/${NAME}`) {
      return handlers.patchConfigMap?.() ?? { status: 200, body: {} };
    }
    if (method === 'GET' && path.startsWith(`/api/v1/namespaces/${NS}/pods?`)) {
      listCount += 1;
      return handlers.listPods?.(listCount) ?? podList();
    }
    if (method === 'GET' && path.startsWith(`/api/v1/namespaces/${NS}/pods/${NAME}-x7k2p/log?`)) {
      return handlers.log?.() ?? { status: 200, body: Buffer.alloc(0) };
    }
    if (method === 'DELETE' && path.startsWith(`/apis/batch/v1/namespaces/${NS}/jobs/${NAME}`)) {
      return handlers.deleteJob?.() ?? { status: 200, body: {} };
    }
    if (method === 'DELETE' && path === `/api/v1/namespaces/${NS}/configmaps/${NAME}`) {
      return handlers.deleteConfigMap?.() ?? { status: 200, body: {} };
    }
    return { status: 404, body: { message: `unexpected ${method} ${path}` } };
  };

  const fetch: KubeFetch = async (url: string, init: KubeFetchInit) => {
    const path = url.replace('https://kube.test:6443', '');
    calls.push({
      method: init.method,
      path,
      headers: init.headers,
      body: init.body === undefined ? undefined : JSON.parse(init.body),
    });
    const reply = route(init.method, path);
    if (reply instanceof Error) throw reply;
    const bytes = Buffer.isBuffer(reply.body) ? reply.body : Buffer.from(JSON.stringify(reply.body ?? {}));
    return {
      status: reply.status,
      arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
    };
  };

  return { fetch, calls, summary: () => calls.map((call) => `${call.method} ${call.path.split('?')[0]}`) };
}

function runnerWith(api: ReturnType<typeof fakeApi>, overrides: { startTimeoutMs?: number } = {}) {
  // A fake clock that only moves when the runner sleeps: deterministic and instant.
  let time = 0;
  const runner = createKubernetesRunner({
    apiUrl: 'https://kube.test:6443',
    namespace: NS,
    imagePullPolicy: 'IfNotPresent',
    workspaceMedium: 'memory',
    startTimeoutMs: overrides.startTimeoutMs ?? 30_000,
    fetch: api.fetch,
    readToken: async () => 'test-token',
    now: () => time,
    sleep: async (ms) => {
      time += ms;
    },
  });
  return { runner, elapsed: () => time };
}

/** Build the base64-framed report a pod log would contain. */
function podLog(stdout: string, code = 0): Buffer {
  const section = (name: string, value: string) => `@@NX ${name} ${value.length}\n${value}\n`;
  const b64 = (value: string) => Buffer.from(value).toString('base64');
  return Buffer.from(
    section('format', 'base64') +
      section('unpack.code', '0') +
      section('compile.code', '0') +
      section('compile.ms', '900') +
      section('compile.out', '') +
      section('compile.out.truncated', '0') +
      section('compile.err', '') +
      section('compile.err.truncated', '0') +
      section('run.code', String(code)) +
      section('run.ms', '120') +
      section('run.out', b64(stdout)) +
      section('run.out.truncated', '0') +
      section('run.err', '') +
      section('run.err.truncated', '0') +
      section('oom', '0') +
      '@@NX end 0\n\n',
  );
}

const CLEANUP = [
  `DELETE /apis/batch/v1/namespaces/${NS}/jobs/${NAME}`,
  `DELETE /api/v1/namespaces/${NS}/configmaps/${NAME}`,
];

describe('kubernetes runner flow (API mocked)', () => {
  it('creates ConfigMap and Job, polls, reads the log and cleans up', async () => {
    const api = fakeApi({
      listPods: (call) => {
        if (call === 1) return podList(); // not scheduled yet
        if (call === 2) return podList(podObject({ waiting: { reason: 'ContainerCreating' } }, 'Pending'));
        if (call === 3) return podList(podObject({ running: {} }));
        return podList(podObject({ terminated: { exitCode: 0, reason: 'Completed' } }, 'Succeeded'));
      },
      log: () => ({ status: 200, body: podLog('Hello, K8s!\n') }),
    });
    const { runner } = runnerWith(api);
    const raw = await runner.execute(javaJob());

    expect(api.summary()).toEqual([
      `POST /api/v1/namespaces/${NS}/configmaps`,
      `POST /apis/batch/v1/namespaces/${NS}/jobs`,
      `PATCH /api/v1/namespaces/${NS}/configmaps/${NAME}`,
      `GET /api/v1/namespaces/${NS}/pods`,
      `GET /api/v1/namespaces/${NS}/pods`,
      `GET /api/v1/namespaces/${NS}/pods`,
      `GET /api/v1/namespaces/${NS}/pods`,
      `GET /api/v1/namespaces/${NS}/pods/${NAME}-x7k2p/log`,
      ...CLEANUP,
    ]);

    // Every call is authenticated with the service-account token.
    for (const call of api.calls) expect(call.headers.authorization).toBe('Bearer test-token');

    const prepared = prepare();
    const config = manifestConfig();
    expect(api.calls[0]?.body).toEqual(buildConfigMapManifest(prepared, config));
    expect(api.calls[1]?.body).toEqual(buildJobManifest(prepared, config));
    expect(api.calls[2]?.headers['content-type']).toBe('application/merge-patch+json');
    expect(api.calls[2]?.body).toEqual({
      metadata: { ownerReferences: [{ apiVersion: 'batch/v1', kind: 'Job', name: NAME, uid: 'job-uid-1' }] },
    });
    expect(api.calls[3]?.path).toContain(`labelSelector=${encodeURIComponent(`nexora.dev/execution-id=${ID}`)}`);
    const logCall = api.calls.find((call) => call.path.includes('/log?'));
    expect(logCall?.path).toContain('container=sandbox');
    expect(logCall?.path).toContain(`limitBytes=${prepared.maxReportBytes + 1}`);
    expect(api.calls.find((call) => call.method === 'DELETE' && call.path.includes('/jobs/'))?.path).toContain(
      'propagationPolicy=Background',
    );

    expect(raw).toMatchObject({ oomKilled: false, deadlineExceeded: false, reportOverflow: false });
    expect(interpretExecution(raw)).toMatchObject({ status: 'success', stdout: 'Hello, K8s!\n', exitCode: 0 });
  });

  it('reports an OOM-killed container as memory_limit', async () => {
    const api = fakeApi({
      listPods: () => podList(podObject({ terminated: { exitCode: 137, reason: 'OOMKilled' } }, 'Failed')),
    });
    const raw = await runnerWith(api).runner.execute(javaJob());
    expect(raw.oomKilled).toBe(true);
    expect(interpretExecution(raw).status).toBe('memory_limit');
    expect(api.summary().slice(-2)).toEqual(CLEANUP);
  });

  it('gives up on a pod that runs past the deadline → timeout, and deletes the Job to kill it', async () => {
    const api = fakeApi({ listPods: () => podList(podObject({ running: {} })) });
    const { runner, elapsed } = runnerWith(api);
    const raw = await runner.execute(javaJob());
    expect(raw.deadlineExceeded).toBe(true);
    expect(interpretExecution(raw).status).toBe('timeout');
    expect(elapsed()).toBeGreaterThan(prepare().deadlineMs);
    expect(api.summary().some((line) => line.endsWith('/log'))).toBe(false);
    expect(api.summary().slice(-2)).toEqual(CLEANUP);
  });

  it('treats the Job-level DeadlineExceeded as a timeout too', async () => {
    const api = fakeApi({
      listPods: () => podList(podObject({ running: {} }, 'Failed', { reason: 'DeadlineExceeded' })),
    });
    const raw = await runnerWith(api).runner.execute(javaJob());
    expect(raw.deadlineExceeded).toBe(true);
  });

  it('answers busy when the pod never starts (no capacity) — and still cleans up', async () => {
    const api = fakeApi({
      listPods: () => podList(podObject({ waiting: { reason: 'ContainerCreating' } }, 'Pending')),
    });
    const { runner, elapsed } = runnerWith(api, { startTimeoutMs: 4_000 });
    await expect(runner.execute(javaJob())).rejects.toMatchObject({
      name: 'RunnerError',
      code: 'busy',
      retryAfterSeconds: 5,
    });
    expect(elapsed()).toBeGreaterThan(4_000);
    expect(api.summary().slice(-2)).toEqual(CLEANUP);
  });

  it.each(['ErrImagePull', 'ImagePullBackOff', 'CreateContainerConfigError', 'InvalidImageName'])(
    'fails fast with runtime_unavailable on %s — and still cleans up',
    async (reason) => {
      const api = fakeApi({ listPods: () => podList(podObject({ waiting: { reason } }, 'Pending')) });
      await expect(runnerWith(api).runner.execute(javaJob())).rejects.toMatchObject({ code: 'runtime_unavailable' });
      expect(api.calls.filter((call) => call.path.includes('/pods?'))).toHaveLength(1);
      expect(api.summary().slice(-2)).toEqual(CLEANUP);
    },
  );

  it('cleans up the ConfigMap when creating the Job fails', async () => {
    const api = fakeApi({ createJob: () => ({ status: 500, body: { message: 'etcd is sad' } }) });
    await expect(runnerWith(api).runner.execute(javaJob())).rejects.toMatchObject({ code: 'runtime_unavailable' });
    expect(api.summary()).toEqual([
      `POST /api/v1/namespaces/${NS}/configmaps`,
      `POST /apis/batch/v1/namespaces/${NS}/jobs`,
      `DELETE /api/v1/namespaces/${NS}/configmaps/${NAME}`,
    ]);
  });

  it('deletes nothing when the ConfigMap itself could not be created', async () => {
    const api = fakeApi({ createConfigMap: () => ({ status: 403, body: { message: 'forbidden' } }) });
    await expect(runnerWith(api).runner.execute(javaJob())).rejects.toMatchObject({ code: 'runtime_unavailable' });
    expect(api.summary()).toEqual([`POST /api/v1/namespaces/${NS}/configmaps`]);
  });

  it('maps quota exhaustion and API throttling to busy', async () => {
    const quota = fakeApi({
      createJob: () => ({ status: 403, body: { message: 'jobs.batch "nx" is forbidden: exceeded quota: sandbox' } }),
    });
    await expect(runnerWith(quota).runner.execute(javaJob())).rejects.toMatchObject({ code: 'busy' });
    const throttled = fakeApi({ createConfigMap: () => ({ status: 429, body: {} }) });
    await expect(runnerWith(throttled).runner.execute(javaJob())).rejects.toMatchObject({ code: 'busy' });
  });

  it('cleans up when the API connection fails mid-flight', async () => {
    const api = fakeApi({ listPods: () => new Error('socket hang up') });
    await expect(runnerWith(api).runner.execute(javaJob())).rejects.toMatchObject({ code: 'runtime_unavailable' });
    expect(api.calls.filter((call) => call.path.includes('/pods?'))).toHaveLength(3); // retried, then gave up
    expect(api.summary().slice(-2)).toEqual(CLEANUP);
  });

  it('tolerates a transient polling failure', async () => {
    const api = fakeApi({
      listPods: (call) => {
        if (call === 1) return new Error('connection reset');
        if (call === 2) return { status: 503, body: {} };
        return podList(podObject({ terminated: { exitCode: 0 } }, 'Succeeded'));
      },
      log: () => ({ status: 200, body: podLog('ok') }),
    });
    const raw = await runnerWith(api).runner.execute(javaJob());
    expect(interpretExecution(raw).status).toBe('success');
  });

  it('still resolves (and does not throw) when cleanup itself fails', async () => {
    const api = fakeApi({
      listPods: () => podList(podObject({ terminated: { exitCode: 0 } }, 'Succeeded')),
      log: () => ({ status: 200, body: podLog('ok') }),
      deleteJob: () => new Error('network down'),
      deleteConfigMap: () => ({ status: 500, body: {} }),
    });
    const raw = await runnerWith(api).runner.execute(javaJob());
    expect(interpretExecution(raw).status).toBe('success');
    expect(api.summary().slice(-2)).toEqual(CLEANUP); // both deletes were attempted
  });

  it('carries on when the owner-reference patch is refused', async () => {
    const api = fakeApi({
      patchConfigMap: () => ({ status: 403, body: { message: 'forbidden' } }),
      listPods: () => podList(podObject({ terminated: { exitCode: 0 } }, 'Succeeded')),
      log: () => ({ status: 200, body: podLog('ok') }),
    });
    expect(interpretExecution(await runnerWith(api).runner.execute(javaJob())).status).toBe('success');
  });

  it('flags an oversized log instead of buffering or parsing it', async () => {
    const api = fakeApi({
      listPods: () => podList(podObject({ terminated: { exitCode: 0 } }, 'Succeeded')),
      log: () => ({ status: 200, body: Buffer.alloc(prepare().maxReportBytes + 1, 0x41) }),
    });
    const raw = await runnerWith(api).runner.execute(javaJob());
    expect(raw.reportOverflow).toBe(true);
    expect(raw.report.byteLength).toBe(0);
    expect(interpretExecution(raw).status).toBe('internal_error');
  });

  it('returns internal_error (not a crash) when the log cannot be read', async () => {
    const api = fakeApi({
      listPods: () => podList(podObject({ terminated: { exitCode: 0 } }, 'Succeeded')),
      log: () => ({ status: 400, body: { message: 'container not found' } }),
    });
    expect(interpretExecution(await runnerWith(api).runner.execute(javaJob())).status).toBe('internal_error');
  });

  it('stops and cleans up when the client aborts while the pod runs', async () => {
    const controller = new AbortController();
    const api = fakeApi({
      listPods: (call) => {
        if (call === 3) controller.abort();
        return podList(podObject({ running: {} }));
      },
    });
    await expect(
      runnerWith(api).runner.execute({ ...javaJob(), signal: controller.signal }),
    ).rejects.toBeInstanceOf(ExecutionAbortedError);
    expect(api.summary().slice(-2)).toEqual(CLEANUP);
  });

  it('creates nothing for an already-aborted request', async () => {
    const api = fakeApi({});
    await expect(
      runnerWith(api).runner.execute({ ...javaJob(), signal: AbortSignal.abort() }),
    ).rejects.toBeInstanceOf(ExecutionAbortedError);
    expect(api.calls).toHaveLength(0);
  });

  it('ready() checks that pods can be listed in the sandbox namespace', async () => {
    const ok = fakeApi({});
    expect(await runnerWith(ok).runner.ready()).toBe(true);
    expect(ok.calls[0]?.path).toBe(`/api/v1/namespaces/${NS}/pods?limit=1`);

    const forbidden = fakeApi({ listPods: () => ({ status: 403, body: {} }) });
    expect(await runnerWith(forbidden).runner.ready()).toBe(false);
    const down = fakeApi({ listPods: () => new Error('ECONNREFUSED') });
    expect(await runnerWith(down).runner.ready()).toBe(false);
  });
});
