/**
 * Pure builders for the Kubernetes objects of one execution: a ConfigMap carrying
 * the workspace archive and a Job whose single pod runs the supervisor script.
 *
 * Every isolation property of the sandbox pod is stated here explicitly, even
 * where it repeats a cluster default — defaults differ between clusters, and this
 * file is what a security review reads.
 */
import { WORKSPACE_DIR } from '@nexora/runtime-contracts';
import type { ImagePullPolicy, WorkspaceMedium } from '../config';
import type { PreparedJob } from '../sandbox/prepare';
import { SANDBOX_GID, SANDBOX_UID, TMP_MB } from './dockerRunner';

/** Read-only mount point of the workspace archive inside the sandbox pod. */
export const INPUT_MOUNT = '/nx/input';
export const ARCHIVE_KEY = 'workspace.tar';
export const ARCHIVE_PATH = `${INPUT_MOUNT}/${ARCHIVE_KEY}`;
export const SANDBOX_CONTAINER = 'sandbox';
export const JOB_APP_LABEL = 'nexora-sandbox-job';
export const EXECUTION_ID_LABEL = 'nexora.dev/execution-id';

/** Finished Jobs are deleted by the gateway; this is the backstop if it crashed. */
const TTL_AFTER_FINISHED_SECONDS = 60;
/** Room for the container's log file (the report) and runtime bookkeeping. */
const BASE_EPHEMERAL_MB = 32;

export interface KubeManifestConfig {
  readonly namespace: string;
  readonly runtimeClass?: string;
  readonly imagePullPolicy: ImagePullPolicy;
  readonly workspaceMedium: WorkspaceMedium;
  /** Time allowed for scheduling, image pull and container start. */
  readonly startTimeoutMs: number;
}

export function objectName(executionId: string): string {
  return `nx-${executionId}`;
}

export function buildLabels(prepared: PreparedJob): Record<string, string> {
  return {
    'app.kubernetes.io/name': JOB_APP_LABEL,
    'app.kubernetes.io/managed-by': 'nexora-sandbox-gateway',
    [EXECUTION_ID_LABEL]: prepared.id,
    'nexora.dev/language': prepared.job.adapter.id,
  };
}

export function buildConfigMapManifest(prepared: PreparedJob, config: KubeManifestConfig): Record<string, unknown> {
  return {
    apiVersion: 'v1',
    kind: 'ConfigMap',
    metadata: {
      name: objectName(prepared.id),
      namespace: config.namespace,
      labels: buildLabels(prepared),
    },
    immutable: true,
    binaryData: { [ARCHIVE_KEY]: prepared.archive.toString('base64') },
  };
}

export function buildJobManifest(prepared: PreparedJob, config: KubeManifestConfig): Record<string, unknown> {
  const { adapter } = prepared.job;
  const { limits } = adapter;
  const name = objectName(prepared.id);
  const labels = buildLabels(prepared);
  const inMemory = config.workspaceMedium === 'memory';

  // Requests equal limits (Guaranteed QoS): the scheduler reserves what a sandbox
  // may use, so sandboxes cannot starve each other and cluster capacity is a
  // simple sum. When the node pool is full the pod stays Pending and the gateway
  // answers `busy` instead of overcommitting.
  const resources = {
    cpu: `${Math.round(limits.cpus * 1000)}m`,
    // tmpfs-backed volumes are charged to the container's memory limit.
    memory: `${Math.floor(limits.memoryMb)}Mi`,
    'ephemeral-storage': `${BASE_EPHEMERAL_MB + (inMemory ? 0 : Math.floor(limits.workspaceMb) + TMP_MB)}Mi`,
  };

  // `medium: Memory` makes sizeLimit a hard tmpfs size enforced by the kernel at
  // write time. Disk-backed emptyDirs are only policed by periodic kubelet
  // eviction, which lets a program overshoot before it is stopped.
  const scratch = (sizeMb: number): Record<string, unknown> => ({
    sizeLimit: `${Math.floor(sizeMb)}Mi`,
    ...(inMemory ? { medium: 'Memory' } : {}),
  });

  return {
    apiVersion: 'batch/v1',
    kind: 'Job',
    metadata: { name, namespace: config.namespace, labels },
    spec: {
      backoffLimit: 0, // never retry: a retry would run untrusted code twice
      completions: 1,
      parallelism: 1,
      // Kubernetes-side wall clock, independent of the gateway staying alive.
      activeDeadlineSeconds: Math.ceil((config.startTimeoutMs + prepared.deadlineMs) / 1000) + 5,
      ttlSecondsAfterFinished: TTL_AFTER_FINISHED_SECONDS,
      template: {
        metadata: { labels },
        spec: {
          restartPolicy: 'Never',
          // No API credentials in the pod: even a full container compromise yields no token.
          automountServiceAccountToken: false,
          // No env vars advertising the address of every Service in the namespace.
          enableServiceLinks: false,
          hostNetwork: false,
          hostPID: false,
          hostIPC: false,
          // The supervisor must be PID 1 of its own PID namespace (see sandbox/script.ts).
          shareProcessNamespace: false,
          // PID 1 ignores SIGTERM, so a grace period would only delay cleanup.
          terminationGracePeriodSeconds: 0,
          ...(config.runtimeClass === undefined ? {} : { runtimeClassName: config.runtimeClass }),
          securityContext: {
            runAsNonRoot: true,
            runAsUser: SANDBOX_UID,
            runAsGroup: SANDBOX_GID,
            fsGroup: SANDBOX_GID,
            seccompProfile: { type: 'RuntimeDefault' },
          },
          containers: [
            {
              name: SANDBOX_CONTAINER,
              image: adapter.image,
              imagePullPolicy: config.imagePullPolicy,
              // `command` replaces the image entrypoint; one argv element holds the
              // whole script, so no shell on any host ever parses it.
              command: ['sh', '-c', prepared.script],
              workingDir: WORKSPACE_DIR,
              env: [{ name: 'HOME', value: '/tmp' }, ...Object.entries(adapter.env ?? {}).map(([name, value]) => ({ name, value }))],
              securityContext: {
                allowPrivilegeEscalation: false,
                readOnlyRootFilesystem: true,
                privileged: false,
                capabilities: { drop: ['ALL'] },
              },
              resources: { requests: resources, limits: resources },
              volumeMounts: [
                { name: 'workspace', mountPath: WORKSPACE_DIR },
                { name: 'tmp', mountPath: '/tmp' },
                { name: 'input', mountPath: INPUT_MOUNT, readOnly: true },
              ],
            },
          ],
          volumes: [
            { name: 'workspace', emptyDir: scratch(limits.workspaceMb) },
            { name: 'tmp', emptyDir: scratch(TMP_MB) },
            { name: 'input', configMap: { name, defaultMode: 0o444 } },
          ],
        },
      },
    },
  };
}
