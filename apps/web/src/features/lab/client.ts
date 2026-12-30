/**
 * Client for the sandbox gateway. The contract (request, result, errors) is
 * shared with the gateway through @nexora/runtime-contracts, and responses are
 * validated before the UI trusts them.
 */
import { apiErrorSchema, executionRequestSchema, executionResultSchema, runtimesResponseSchema, type ApiErrorCode, type ExecutionRequest, type ExecutionResult, type RuntimeInfo } from '@nexora/runtime-contracts';

const BASE = (process.env.NEXT_PUBLIC_SANDBOX_URL ?? '/api/sandbox').replace(/\/+$/, '');

export type LabErrorCode = ApiErrorCode | 'unreachable' | 'bad_response';

export class LabError extends Error {
  constructor(
    readonly code: LabErrorCode,
    message: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'LabError';
  }
}

async function parseJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

async function request(path: string, init: RequestInit): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, { ...init, headers: { accept: 'application/json', ...init.headers } });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new LabError('unreachable', 'The execution service could not be reached.');
  }
  const body = await parseJson(response);
  if (!response.ok) {
    const parsed = apiErrorSchema.safeParse(body);
    if (parsed.success) throw new LabError(parsed.data.error.code, parsed.data.error.message, parsed.data.error.retryAfterSeconds);
    // A static host answers unknown paths with an HTML 404: there is no gateway behind this origin.
    if (response.status === 404) throw new LabError('unreachable', 'No execution service is deployed behind this site.');
    throw new LabError('bad_response', `The execution service answered with HTTP ${response.status}.`);
  }
  return body;
}

export async function fetchRuntimes(signal?: AbortSignal): Promise<RuntimeInfo[]> {
  const parsed = runtimesResponseSchema.safeParse(await request('/v1/runtimes', { signal }));
  if (!parsed.success) throw new LabError('unreachable', 'The execution service did not return a runtime list.');
  return parsed.data.runtimes;
}

/** Runs a program. Compile errors and crashes are results, not exceptions. */
export async function execute(input: ExecutionRequest, signal?: AbortSignal): Promise<ExecutionResult> {
  const valid = executionRequestSchema.safeParse(input);
  if (!valid.success) throw new LabError('invalid_request', valid.error.issues[0]?.message ?? 'The program could not be sent.');
  const body = await request('/v1/executions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(valid.data), signal });
  const parsed = executionResultSchema.safeParse(body);
  if (!parsed.success) throw new LabError('bad_response', 'The execution service returned a result this page does not understand.');
  return parsed.data;
}

export const STATUS_TEXT: Record<ExecutionResult['status'], { label: string; tone: string }> = {
  success: { label: 'Finished', tone: 'var(--nx-green)' },
  compile_error: { label: 'Did not compile', tone: 'var(--nx-rose)' },
  runtime_error: { label: 'Failed while running', tone: 'var(--nx-rose)' },
  timeout: { label: 'Stopped: time limit reached', tone: 'var(--nx-amber)' },
  memory_limit: { label: 'Stopped: memory limit reached', tone: 'var(--nx-amber)' },
  output_limit: { label: 'Stopped: too much output', tone: 'var(--nx-amber)' },
  internal_error: { label: 'The sandbox failed', tone: 'var(--nx-rose)' },
};
