import type { ApiError, ApiErrorCode } from '@nexora/runtime-contracts';

/** An error with a defined HTTP representation. Anything else becomes a 500. */
export class HttpError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly retryAfterSeconds: number | undefined;
  /** Extra response headers (e.g. `Allow`). */
  readonly headers: Readonly<Record<string, string>>;
  /** Ask the client to drop the connection, e.g. after an oversized upload. */
  readonly closeConnection: boolean;

  constructor(
    status: number,
    code: ApiErrorCode,
    message: string,
    options: {
      retryAfterSeconds?: number;
      headers?: Record<string, string>;
      closeConnection?: boolean;
    } = {},
  ) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = options.retryAfterSeconds;
    this.headers = options.headers ?? {};
    this.closeConnection = options.closeConnection ?? false;
  }
}

export function toApiError(error: HttpError): ApiError {
  return {
    error: {
      code: error.code,
      message: error.message,
      ...(error.retryAfterSeconds === undefined ? {} : { retryAfterSeconds: error.retryAfterSeconds }),
    },
  };
}

/**
 * Unknown failures become a generic 500. The real error is logged by the caller;
 * its message is never sent to the client, where it could leak internals.
 */
export function asHttpError(error: unknown): HttpError {
  if (error instanceof HttpError) return error;
  return new HttpError(500, 'internal_error', 'internal error');
}
