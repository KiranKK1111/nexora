/**
 * Runs each job as a Kubernetes Job in the sandbox namespace.
 *
 * Per execution:
 *   1. create a ConfigMap holding the workspace archive,
 *   2. create a Job whose pod mounts it read-only and runs the supervisor,
 *   3. poll the pod until its container terminates (or a deadline passes),
 *   4. read the pod log — the supervisor's framed report,
 *   5. delete the Job and the ConfigMap, always, in a `finally`.
 *
 * The gateway's service account needs, in the sandbox namespace only:
 *   configmaps: create, delete, patch · jobs.batch: create, delete ·
 *   pods: list · pods/log: get
 * It needs nothing cluster-wide and nothing in its own namespace.
 *
 * Network isolation of sandbox pods is NOT done here: it relies on a default-deny
 * NetworkPolicy (ingress and egress) in the sandbox namespace, managed with the
 * rest of the infrastructure. Likewise the per-pod process limit is the kubelet's
 * `podPidsLimit`; Kubernetes has no per-pod field for it.
 */
import type { ImagePullPolicy, WorkspaceMedium } from '../config';
import { silentLogger } from '../log';
import type { Logger } from '../log';
import { prepareJob } from '../sandbox/prepare';
import {
  SERVICE_ACCOUNT_DIR,
  createHttpsFetch,
  createKubeApi,
  createTokenReader,
  statusMessage,
} from './kubeClient';
import type { KubeApi, KubeApiResponse, KubeFetch } from './kubeClient';
import {
  ARCHIVE_PATH,
  EXECUTION_ID_LABEL,
  SANDBOX_CONTAINER,
  buildConfigMapManifest,
  buildJobManifest,
  objectName,
} from './kubeManifest';
import type { KubeManifestConfig } from './kubeManifest';
import { cachedProbe } from './readyCache';
import { ExecutionAbortedError, RunnerError } from './runner';
import type { ExecutionJob, RawExecution, Runner } from './runner';

export { buildConfigMapManifest, buildJobManifest } from './kubeManifest';

/** Container states that will not fix themselves within one request. */
const FATAL_WAITING_REASONS = new Set([
  'ErrImagePull',
  'ImagePullBackOff',
  'ErrImageNeverPull',
  'InvalidImageName',
  'CreateContainerConfigError',
  'CreateContainerError',
  'RunContainerError',
]);

const READY_TTL_MS = 5_000;
const MAX_CONSECUTIVE_POLL_FAILURES = 3;
const BUSY_RETRY_SECONDS = 5;

export interface KubernetesRunnerOptions {
  readonly apiUrl: string;
  readonly namespace: string;
  readonly runtimeClass?: string;
  readonly imagePullPolicy: ImagePullPolicy;
  readonly workspaceMedium: WorkspaceMedium;
  readonly startTimeoutMs: number;
  readonly logger?: Logger;
  // --- injectable for tests -------------------------------------------------
  readonly fetch?: KubeFetch;
  readonly readToken?: () => Promise<string>;
  readonly now?: () => number;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly pollIntervalMs?: number;
}

/** The few pod fields the runner acts on. */
export interface PodView {
  readonly name: string;
  readonly phase: string;
  readonly reason?: string;
  readonly waitingReason?: string;
  readonly running: boolean;
  readonly terminated?: { readonly exitCode: number | null; readonly reason?: string };
}

type Json = Record<string, unknown>;
const asObject = (value: unknown): Json | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Json) : undefined;
const asString = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);

/** Extract a `PodView` from a Pod object; `null` if it does not look like one. */
export function viewPod(pod: unknown): PodView | null {
  const root = asObject(pod);
  const name = asString(asObject(root?.metadata)?.name);
  if (root === undefined || name === undefined) return null;
  const status = asObject(root.status) ?? {};
  const statuses = Array.isArray(status.containerStatuses) ? status.containerStatuses : [];
  const container = statuses.map(asObject).find((entry) => entry?.name === SANDBOX_CONTAINER);
  const state = asObject(container?.state) ?? {};
  const terminated = asObject(state.terminated);
  return {
    name,
    phase: asString(status.phase) ?? 'Unknown',
    reason: asString(status.reason),
    waitingReason: asString(asObject(state.waiting)?.reason),
    running: asObject(state.running) !== undefined,
    terminated:
      terminated === undefined
        ? undefined
        : {
            exitCode: typeof terminated.exitCode === 'number' ? terminated.exitCode : null,
            reason: asString(terminated.reason),
          },
  };
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

export function createKubernetesRunner(options: KubernetesRunnerOptions): Runner {
  const logger = options.logger ?? silentLogger;
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? defaultSleep;
  const pollIntervalMs = options.pollIntervalMs ?? 250;
  const namespace = options.namespace;
  const manifestConfig: KubeManifestConfig = {
    namespace,
    runtimeClass: options.runtimeClass,
    imagePullPolicy: options.imagePullPolicy,
    workspaceMedium: options.workspaceMedium,
    startTimeoutMs: options.startTimeoutMs,
  };

  const api: KubeApi = createKubeApi({
    baseUrl: options.apiUrl,
    fetch: options.fetch ?? createHttpsFetch({ caFile: `${SERVICE_ACCOUNT_DIR}/ca.crt` }),
    readToken: options.readToken ?? createTokenReader(`${SERVICE_ACCOUNT_DIR}/token`),
  });

  const core = `/api/v1/namespaces/${namespace}`;
  const batch = `/apis/batch/v1/namespaces/${namespace}`;
  let warnedAboutOwnerPatch = false;

  /** Map a failed create call to the error the client should see. */
  const createFailure = (what: string, response: KubeApiResponse): RunnerError => {
    const message = statusMessage(response.body);
    logger.error(`kubernetes: creating ${what} failed`, { status: response.status, detail: message });
    // 429: API priority-and-fairness. 403 "exceeded quota": the namespace's
    // ResourceQuota is the cluster-wide ceiling on concurrent sandboxes.
    if (response.status === 429 || (response.status === 403 && /exceeded quota/i.test(message))) {
      return new RunnerError('busy', 'sandbox capacity is exhausted', BUSY_RETRY_SECONDS);
    }
    return new RunnerError('runtime_unavailable', 'the sandbox could not be created');
  };

  const cleanup = async (name: string, jobCreated: boolean, configMapCreated: boolean): Promise<void> => {
    const remove = async (what: string, path: string): Promise<void> => {
      try {
        const response = await api.request('DELETE', path);
        if (response.status >= 300 && response.status !== 404) {
          logger.warn(`kubernetes: deleting ${what} failed`, { name, status: response.status });
        }
      } catch (error) {
        // Not fatal for the request: ttlSecondsAfterFinished removes the Job and
        // the owner reference removes the ConfigMap with it.
        logger.warn(`kubernetes: deleting ${what} failed`, { name, error: String(error) });
      }
    };
    await Promise.all([
      // Background propagation: the Job object goes now, its pod is garbage-collected.
      jobCreated ? remove('job', `${batch}/jobs/${name}?propagationPolicy=Background`) : undefined,
      configMapCreated ? remove('configmap', `${core}/configmaps/${name}`) : undefined,
    ]);
  };

  /**
   * Make the Job own the ConfigMap, so that if this process dies before `finally`
   * runs, the Job's TTL clean-up takes the ConfigMap with it. Best effort.
   */
  const adoptConfigMap = async (name: string, jobBody: Buffer): Promise<void> => {
    try {
      const uid = asString(asObject(asObject(JSON.parse(jobBody.toString('utf8')))?.metadata)?.uid);
      if (uid === undefined) return;
      const response = await api.request('PATCH', `${core}/configmaps/${name}`, {
        contentType: 'application/merge-patch+json',
        body: {
          metadata: {
            ownerReferences: [{ apiVersion: 'batch/v1', kind: 'Job', name, uid }],
          },
        },
      });
      if (response.status >= 300) throw new Error(`status ${response.status}`);
    } catch (error) {
      if (!warnedAboutOwnerPatch) {
        warnedAboutOwnerPatch = true;
        logger.warn('kubernetes: could not set the ConfigMap owner reference (logged once)', {
          error: String(error),
        });
      }
    }
  };

  const findPod = async (executionId: string): Promise<PodView | null> => {
    const selector = encodeURIComponent(`${EXECUTION_ID_LABEL}=${executionId}`);
    const response = await api.request('GET', `${core}/pods?labelSelector=${selector}&limit=1`);
    if (response.status !== 200) throw new Error(`listing pods returned ${response.status}`);
    const items = asObject(JSON.parse(response.body.toString('utf8')))?.items;
    return Array.isArray(items) && items.length > 0 ? viewPod(items[0]) : null;
  };

  const execute = async (job: ExecutionJob): Promise<RawExecution> => {
    const prepared = prepareJob(job, {
      source: { kind: 'file', path: ARCHIVE_PATH },
      // The pod-log API is a text log pipeline; base64 keeps the report intact
      // whatever bytes the program printed.
      encoding: 'base64',
    });
    const name = objectName(prepared.id);
    const throwIfAborted = (): void => {
      if (job.signal?.aborted === true) throw new ExecutionAbortedError();
    };

    let configMapCreated = false;
    let jobCreated = false;
    try {
      throwIfAborted();
      const configMap = await api.request('POST', `${core}/configmaps`, {
        body: buildConfigMapManifest(prepared, manifestConfig),
      });
      if (configMap.status !== 201) throw createFailure('configmap', configMap);
      configMapCreated = true;

      const created = await api.request('POST', `${batch}/jobs`, {
        body: buildJobManifest(prepared, manifestConfig),
      });
      if (created.status !== 201) throw createFailure('job', created);
      jobCreated = true;
      await adoptConfigMap(name, created.body);

      const submittedAt = now();
      let runningSince: number | undefined;
      let interval = pollIntervalMs;
      let pollFailures = 0;
      let finished: PodView | undefined;
      let deadlineExceeded = false;

      for (;;) {
        throwIfAborted();
        let pod: PodView | null = null;
        try {
          pod = await findPod(prepared.id);
          pollFailures = 0;
        } catch (error) {
          pollFailures += 1;
          if (pollFailures >= MAX_CONSECUTIVE_POLL_FAILURES) {
            logger.error('kubernetes: polling the sandbox pod failed', { name, error: String(error) });
            throw new RunnerError('runtime_unavailable', 'lost contact with the sandbox');
          }
        }

        if (pod !== null) {
          if (pod.terminated !== undefined || pod.phase === 'Succeeded' || pod.phase === 'Failed') {
            finished = pod;
            break;
          }
          if (pod.waitingReason !== undefined && FATAL_WAITING_REASONS.has(pod.waitingReason)) {
            logger.error('kubernetes: sandbox pod cannot start', { name, reason: pod.waitingReason });
            throw new RunnerError('runtime_unavailable', 'the sandbox image could not be started');
          }
          if (pod.running && runningSince === undefined) runningSince = now();
        }

        if (runningSince === undefined) {
          // Still Pending: no node has room (or the image is being pulled). That is
          // a capacity problem, not a slow program — tell the client to retry.
          if (now() - submittedAt > options.startTimeoutMs) {
            throw new RunnerError('busy', 'no sandbox capacity available', BUSY_RETRY_SECONDS);
          }
        } else if (now() - runningSince > prepared.deadlineMs) {
          deadlineExceeded = true;
          break;
        }

        await sleep(interval);
        interval = Math.min(1_000, Math.ceil(interval * 1.5));
      }

      if (finished === undefined) {
        // Our own deadline fired; deleting the Job in `finally` kills the pod.
        return { report: new Uint8Array(0), reportOverflow: false, oomKilled: false, deadlineExceeded };
      }

      const oomKilled = finished.terminated?.reason === 'OOMKilled';
      // The Job's activeDeadlineSeconds fired before ours.
      const killedByDeadline = finished.reason === 'DeadlineExceeded';

      let report: Uint8Array = new Uint8Array(0);
      let reportOverflow = false;
      const log = await api.request(
        'GET',
        `${core}/pods/${finished.name}/log?container=${SANDBOX_CONTAINER}&limitBytes=${prepared.maxReportBytes + 1}`,
      );
      if (log.status === 200) {
        if (log.body.length > prepared.maxReportBytes) reportOverflow = true;
        else report = log.body;
      } else {
        logger.warn('kubernetes: reading the sandbox log failed', { name, status: log.status });
      }

      return { report, reportOverflow, oomKilled, deadlineExceeded: killedByDeadline };
    } finally {
      await cleanup(name, jobCreated, configMapCreated);
    }
  };

  const probe = async (): Promise<boolean> => {
    // Exercises everything an execution needs first: DNS/route, CA, token, RBAC.
    const response = await api.request('GET', `${core}/pods?limit=1`);
    return response.status === 200;
  };

  return { kind: 'kubernetes', ready: cachedProbe(probe, READY_TTL_MS), execute };
}
