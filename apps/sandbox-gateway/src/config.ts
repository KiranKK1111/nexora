/**
 * Environment → typed, validated configuration.
 *
 * Every problem is collected and reported together, and an invalid value stops the
 * process at start-up: a gateway that guesses its security settings is worse than
 * one that refuses to start.
 */

export type RunnerKind = 'kubernetes' | 'docker' | 'disabled';
export type ImagePullPolicy = 'IfNotPresent' | 'Always' | 'Never';
export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'silent';
export type WorkspaceMedium = 'memory' | 'disk';

export interface GatewayConfig {
  readonly port: number;
  /** Prefix all routes are served under, e.g. `/api/sandbox`. Empty string for none. */
  readonly basePath: string;
  readonly runner: RunnerKind;
  readonly maxConcurrent: number;
  readonly maxQueue: number;
  readonly queueWaitMs: number;
  readonly rateLimitPerMin: number;
  readonly rateLimitBurst: number;
  /** Exact origins allowed to call the API from a browser, or `'*'` if explicitly configured. */
  readonly allowedOrigins: readonly string[] | '*';
  readonly trustProxy: boolean;
  readonly sandboxNamespace: string;
  readonly runtimeClass: string | undefined;
  readonly imagePullPolicy: ImagePullPolicy;
  readonly logLevel: LogLevel;
  /** Backing store of the Kubernetes workspace volume. */
  readonly workspaceMedium: WorkspaceMedium;
  /** How long a sandbox may take to start (schedule, pull, create) before the request is answered `busy`. */
  readonly startTimeoutMs: number;
  /** How long in-flight executions may finish after SIGTERM. */
  readonly shutdownGraceMs: number;
  /** In-cluster API server URL, derived from the variables Kubernetes injects into every pod. */
  readonly kubernetesApiUrl: string | undefined;
}

export class ConfigError extends Error {
  constructor(readonly problems: readonly string[]) {
    super(`Invalid configuration:\n- ${problems.join('\n- ')}`);
    this.name = 'ConfigError';
  }
}

type Env = Readonly<Record<string, string | undefined>>;

const DNS_LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

export function loadConfig(env: Env = process.env): GatewayConfig {
  const problems: string[] = [];
  const raw = (name: string): string | undefined => {
    const value = env[name]?.trim();
    return value === undefined || value === '' ? undefined : value;
  };

  const int = (name: string, fallback: number, min: number, max: number): number => {
    const value = raw(name);
    if (value === undefined) return fallback;
    const parsed = Number(value);
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
      problems.push(`${name} must be an integer between ${min} and ${max} (got "${value}")`);
      return fallback;
    }
    return parsed;
  };

  const oneOf = <T extends string>(name: string, fallback: T, allowed: readonly T[]): T => {
    const value = raw(name);
    if (value === undefined) return fallback;
    const match = allowed.find((candidate) => candidate.toLowerCase() === value.toLowerCase());
    if (match === undefined) {
      problems.push(`${name} must be one of ${allowed.join(', ')} (got "${value}")`);
      return fallback;
    }
    return match;
  };

  const bool = (name: string, fallback: boolean): boolean => {
    const value = raw(name)?.toLowerCase();
    if (value === undefined) return fallback;
    if (['1', 'true', 'yes', 'on'].includes(value)) return true;
    if (['0', 'false', 'no', 'off'].includes(value)) return false;
    problems.push(`${name} must be true or false (got "${value}")`);
    return fallback;
  };

  // --- BASE_PATH -----------------------------------------------------------
  let basePath = raw('BASE_PATH') ?? '';
  if (basePath === '/') basePath = '';
  if (basePath !== '' && !/^(\/[A-Za-z0-9_-]+)+$/.test(basePath)) {
    problems.push(`BASE_PATH must look like "/api/sandbox" with no trailing slash (got "${basePath}")`);
    basePath = '';
  }

  // --- ALLOWED_ORIGINS -----------------------------------------------------
  // Empty by default: only same-origin pages can use the API from a browser.
  // `*` is honoured only when it is the sole, explicit value.
  let allowedOrigins: readonly string[] | '*' = [];
  const originList = (raw('ALLOWED_ORIGINS') ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin !== '');
  if (originList.includes('*')) {
    if (originList.length === 1) allowedOrigins = '*';
    else problems.push('ALLOWED_ORIGINS: "*" cannot be combined with other origins');
  } else {
    const valid: string[] = [];
    for (const origin of originList) {
      let normalized: string | undefined;
      try {
        const url = new URL(origin);
        if (url.protocol === 'http:' || url.protocol === 'https:') normalized = url.origin;
      } catch {
        normalized = undefined;
      }
      if (normalized === undefined || normalized !== origin) {
        problems.push(`ALLOWED_ORIGINS: "${origin}" is not an origin like "https://example.com"`);
      } else {
        valid.push(normalized);
      }
    }
    allowedOrigins = valid;
  }

  // --- Kubernetes ----------------------------------------------------------
  const sandboxNamespace = raw('SANDBOX_NAMESPACE') ?? 'nexora-sandbox';
  if (!DNS_LABEL.test(sandboxNamespace)) {
    problems.push(`SANDBOX_NAMESPACE must be a DNS label (got "${sandboxNamespace}")`);
  }
  const runtimeClass = raw('RUNTIME_CLASS');
  if (runtimeClass !== undefined && !DNS_LABEL.test(runtimeClass)) {
    problems.push(`RUNTIME_CLASS must be a DNS label such as "gvisor" (got "${runtimeClass}")`);
  }

  const runner = oneOf<RunnerKind>('RUNNER', 'disabled', ['kubernetes', 'docker', 'disabled']);

  let kubernetesApiUrl: string | undefined;
  const kubeHost = raw('KUBERNETES_SERVICE_HOST');
  const kubePort = raw('KUBERNETES_SERVICE_PORT') ?? '443';
  if (kubeHost !== undefined) {
    if (!/^[A-Za-z0-9.:-]+$/.test(kubeHost) || !/^\d{1,5}$/.test(kubePort)) {
      problems.push('KUBERNETES_SERVICE_HOST / KUBERNETES_SERVICE_PORT are malformed');
    } else {
      // IPv6 literals need brackets in a URL.
      kubernetesApiUrl = `https://${kubeHost.includes(':') ? `[${kubeHost}]` : kubeHost}:${kubePort}`;
    }
  } else if (runner === 'kubernetes') {
    problems.push(
      'RUNNER=kubernetes requires running inside a cluster (KUBERNETES_SERVICE_HOST is not set)',
    );
  }

  const config: GatewayConfig = {
    port: int('PORT', 8787, 0, 65_535),
    basePath,
    runner,
    maxConcurrent: int('MAX_CONCURRENT', 4, 1, 1_000),
    maxQueue: int('MAX_QUEUE', 32, 0, 100_000),
    queueWaitMs: int('QUEUE_WAIT_MS', 15_000, 0, 600_000),
    rateLimitPerMin: int('RATE_LIMIT_PER_MIN', 20, 1, 100_000),
    rateLimitBurst: int('RATE_LIMIT_BURST', 8, 1, 100_000),
    allowedOrigins,
    trustProxy: bool('TRUST_PROXY', false),
    sandboxNamespace,
    runtimeClass,
    imagePullPolicy: oneOf<ImagePullPolicy>('IMAGE_PULL_POLICY', 'IfNotPresent', [
      'IfNotPresent',
      'Always',
      'Never',
    ]),
    logLevel: oneOf<LogLevel>('LOG_LEVEL', 'info', ['debug', 'info', 'warn', 'error', 'silent']),
    workspaceMedium: oneOf<WorkspaceMedium>('WORKSPACE_MEDIUM', 'memory', ['memory', 'disk']),
    startTimeoutMs: int('SANDBOX_START_TIMEOUT_MS', 30_000, 1_000, 600_000),
    shutdownGraceMs: int('SHUTDOWN_GRACE_MS', 25_000, 0, 600_000),
    kubernetesApiUrl,
  };

  if (problems.length > 0) throw new ConfigError(problems);
  return config;
}
