import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../src/config';

const problemsOf = (env: Record<string, string>): string[] => {
  try {
    loadConfig(env);
  } catch (error) {
    if (error instanceof ConfigError) return [...error.problems];
    throw error;
  }
  return [];
};

describe('loadConfig', () => {
  it('has safe defaults: no runner, no cross-origin access, no proxy trust', () => {
    expect(loadConfig({})).toEqual({
      port: 8787,
      basePath: '',
      runner: 'disabled',
      maxConcurrent: 4,
      maxQueue: 32,
      queueWaitMs: 15_000,
      rateLimitPerMin: 20,
      rateLimitBurst: 8,
      allowedOrigins: [],
      trustProxy: false,
      sandboxNamespace: 'nexora-sandbox',
      runtimeClass: undefined,
      imagePullPolicy: 'IfNotPresent',
      logLevel: 'info',
      workspaceMedium: 'memory',
      startTimeoutMs: 30_000,
      shutdownGraceMs: 25_000,
      kubernetesApiUrl: undefined,
    });
  });

  it('reads every variable', () => {
    const config = loadConfig({
      PORT: '9000',
      BASE_PATH: '/api/sandbox',
      RUNNER: 'kubernetes',
      MAX_CONCURRENT: '16',
      MAX_QUEUE: '0',
      QUEUE_WAIT_MS: '5000',
      RATE_LIMIT_PER_MIN: '60',
      RATE_LIMIT_BURST: '10',
      ALLOWED_ORIGINS: 'https://nexora.example, http://localhost:3000',
      TRUST_PROXY: 'true',
      SANDBOX_NAMESPACE: 'sandbox-prod',
      RUNTIME_CLASS: 'gvisor',
      IMAGE_PULL_POLICY: 'Never',
      LOG_LEVEL: 'debug',
      WORKSPACE_MEDIUM: 'disk',
      SANDBOX_START_TIMEOUT_MS: '45000',
      SHUTDOWN_GRACE_MS: '10000',
      KUBERNETES_SERVICE_HOST: '10.96.0.1',
      KUBERNETES_SERVICE_PORT: '443',
    });
    expect(config).toEqual({
      port: 9000,
      basePath: '/api/sandbox',
      runner: 'kubernetes',
      maxConcurrent: 16,
      maxQueue: 0,
      queueWaitMs: 5000,
      rateLimitPerMin: 60,
      rateLimitBurst: 10,
      allowedOrigins: ['https://nexora.example', 'http://localhost:3000'],
      trustProxy: true,
      sandboxNamespace: 'sandbox-prod',
      runtimeClass: 'gvisor',
      imagePullPolicy: 'Never',
      logLevel: 'debug',
      workspaceMedium: 'disk',
      startTimeoutMs: 45_000,
      shutdownGraceMs: 10_000,
      kubernetesApiUrl: 'https://10.96.0.1:443',
    });
  });

  it('treats empty strings as unset and normalises BASE_PATH "/"', () => {
    const config = loadConfig({ PORT: '', RUNNER: '  ', BASE_PATH: '/', ALLOWED_ORIGINS: '' });
    expect(config.port).toBe(8787);
    expect(config.runner).toBe('disabled');
    expect(config.basePath).toBe('');
    expect(config.allowedOrigins).toEqual([]);
  });

  it('brackets an IPv6 API server address', () => {
    expect(loadConfig({ KUBERNETES_SERVICE_HOST: 'fd00::1' }).kubernetesApiUrl).toBe('https://[fd00::1]:443');
  });

  it('allows "*" only as the sole explicit origin', () => {
    expect(loadConfig({ ALLOWED_ORIGINS: '*' }).allowedOrigins).toBe('*');
    expect(problemsOf({ ALLOWED_ORIGINS: '*,https://a.example' })).toHaveLength(1);
  });

  it.each([
    ['RUNNER', 'local'],
    ['RUNNER', 'shell'],
    ['RUNNER', 'host'],
    ['RUNNER', 'none'],
    ['PORT', '70000'],
    ['PORT', '-1'],
    ['PORT', '80.5'],
    ['PORT', 'http'],
    ['MAX_CONCURRENT', '0'],
    ['MAX_QUEUE', '-3'],
    ['RATE_LIMIT_PER_MIN', '0'],
    ['RATE_LIMIT_BURST', 'lots'],
    ['BASE_PATH', 'api'],
    ['BASE_PATH', '/api/'],
    ['BASE_PATH', '/api/../x'],
    ['BASE_PATH', '/a b'],
    ['ALLOWED_ORIGINS', 'nexora.example'],
    ['ALLOWED_ORIGINS', 'https://nexora.example/path'],
    ['ALLOWED_ORIGINS', 'https://nexora.example/'],
    ['ALLOWED_ORIGINS', 'ftp://nexora.example'],
    ['TRUST_PROXY', 'maybe'],
    ['SANDBOX_NAMESPACE', 'Not_A_Label'],
    ['RUNTIME_CLASS', 'gVisor!'],
    ['IMAGE_PULL_POLICY', 'Sometimes'],
    ['LOG_LEVEL', 'verbose'],
    ['WORKSPACE_MEDIUM', 'floppy'],
  ])('rejects %s=%j', (name, value) => {
    const problems = problemsOf({ [name]: value });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(name);
  });

  it('cannot be asked for a runner that executes on the gateway host', () => {
    // The only accepted values. In particular the test-only local shell runner is not one.
    for (const value of ['kubernetes', 'docker', 'disabled']) {
      expect(problemsOf({ RUNNER: value, KUBERNETES_SERVICE_HOST: '10.0.0.1' })).toEqual([]);
    }
    for (const value of ['local-shell-test', 'localShell', 'process', 'exec', 'fake', 'test']) {
      expect(problemsOf({ RUNNER: value })).toHaveLength(1);
    }
  });

  it('requires an in-cluster environment for RUNNER=kubernetes', () => {
    expect(problemsOf({ RUNNER: 'kubernetes' })[0]).toContain('KUBERNETES_SERVICE_HOST');
  });

  it('reports all problems at once', () => {
    expect(problemsOf({ PORT: 'x', RUNNER: 'y', LOG_LEVEL: 'z' })).toHaveLength(3);
  });
});
