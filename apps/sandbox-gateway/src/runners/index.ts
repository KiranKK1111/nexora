import type { GatewayConfig } from '../config';
import type { Logger } from '../log';
import { createDisabledRunner } from './disabledRunner';
import { createDockerRunner } from './dockerRunner';
import { createKubernetesRunner } from './kubernetesRunner';
import type { Runner } from './runner';

/**
 * The only place a runner is chosen. `RUNNER` can select exactly these three; in
 * particular there is no value that runs code on the gateway's own host, and the
 * default is the runner that refuses everything.
 */
export function createRunner(config: GatewayConfig, logger: Logger): Runner {
  switch (config.runner) {
    case 'docker':
      return createDockerRunner({
        imagePullPolicy: config.imagePullPolicy,
        startTimeoutMs: config.startTimeoutMs,
        logger,
      });
    case 'kubernetes': {
      if (config.kubernetesApiUrl === undefined) {
        // loadConfig already rejects this combination; kept so the type narrows
        // and a future refactor cannot silently fall through to another runner.
        throw new Error('RUNNER=kubernetes requires an in-cluster API server address');
      }
      return createKubernetesRunner({
        apiUrl: config.kubernetesApiUrl,
        namespace: config.sandboxNamespace,
        runtimeClass: config.runtimeClass,
        imagePullPolicy: config.imagePullPolicy,
        workspaceMedium: config.workspaceMedium,
        startTimeoutMs: config.startTimeoutMs,
        logger,
      });
    }
    case 'disabled':
      return createDisabledRunner();
  }
}
