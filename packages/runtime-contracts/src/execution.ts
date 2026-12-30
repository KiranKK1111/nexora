/**
 * Wire contract between the web Coding Lab, the sandbox gateway and runtime adapters.
 *
 * Browser-safe: no `node:` imports. The same schemas validate on both sides, so the
 * lab can reject a bad request before sending it and the gateway never trusts the lab.
 */
import { z } from 'zod';

// ---------------------------------------------------------------------------
// Limits (exported so clients can show them and tests can reference them)
// ---------------------------------------------------------------------------

/** Maximum number of source files in one execution request. */
export const MAX_FILES = 20;
/** Maximum length of one file path, in characters (paths are ASCII, so also bytes). */
export const MAX_PATH_LENGTH = 200;
/** Maximum length of one path segment. 100 is the hard limit of a ustar `name` field. */
export const MAX_PATH_SEGMENT_LENGTH = 100;
/** Maximum combined size of all file contents, in UTF-8 bytes. */
export const MAX_TOTAL_SOURCE_BYTES = 256 * 1024;
/** Maximum size of the program's stdin, in UTF-8 bytes. */
export const MAX_STDIN_BYTES = 64 * 1024;
/**
 * Hard cap on the HTTP request body. Larger than the content limits because JSON
 * escaping inflates source text; the gateway stops reading at this many bytes.
 */
export const MAX_REQUEST_BODY_BYTES = 1024 * 1024;
/**
 * First path segment reserved for the sandbox supervisor (captured output, class
 * files, the stdin file). User files may not live under it.
 */
export const RESERVED_PATH_SEGMENT = '.nx';

/** Adapter / language ids: short lowercase slugs such as `java`, `python`, `cpp`. */
export const LANGUAGE_ID_PATTERN = /^[a-z][a-z0-9-]{0,31}$/;

const PATH_CHARSET = /^[A-Za-z0-9._/-]+$/;

const encoder = new TextEncoder();

/** UTF-8 byte length of a string, without `node:buffer`. */
export function utf8ByteLength(value: string): number {
  return encoder.encode(value).length;
}

/**
 * Validates a workspace-relative POSIX path. Returns `null` when the path is
 * acceptable, otherwise a human-readable reason.
 *
 * Why so strict: these paths end up in a tar archive, on a filesystem and as
 * arguments on a compiler command line. Restricting them to a boring charset
 * removes whole classes of problems (shell metacharacters, option injection,
 * traversal, encoding tricks) before any other layer has to care.
 */
export function validateSourcePath(path: string): string | null {
  if (path.length === 0) return 'path must not be empty';
  if (path.length > MAX_PATH_LENGTH) return `path must be at most ${MAX_PATH_LENGTH} characters`;
  if (path.includes('\0')) return 'path must not contain NUL';
  if (path.includes('\\')) return 'path must use forward slashes, not backslashes';
  if (path.startsWith('/')) return 'path must be relative (no leading "/")';
  if (!PATH_CHARSET.test(path)) return 'path may only contain A-Z a-z 0-9 . _ / -';
  const segments = path.split('/');
  for (const segment of segments) {
    if (segment.length === 0) return 'path must not contain empty segments or a trailing "/"';
    if (segment === '.' || segment === '..') return 'path must not contain "." or ".." segments';
    // A leading "-" would be read as an option by compilers and tools even when quoted.
    if (segment.startsWith('-')) return 'path segments must not start with "-"';
    if (segment.length > MAX_PATH_SEGMENT_LENGTH) {
      return `path segments must be at most ${MAX_PATH_SEGMENT_LENGTH} characters`;
    }
  }
  if (segments[0] === RESERVED_PATH_SEGMENT) {
    return `paths under "${RESERVED_PATH_SEGMENT}/" are reserved for the sandbox`;
  }
  return null;
}

/**
 * Marker carried in `params.apiCode` of size-related issues so the gateway can
 * answer 413 `payload_too_large` instead of a generic 400.
 */
export const PAYLOAD_TOO_LARGE_ISSUE = 'payload_too_large';

// ---------------------------------------------------------------------------
// Request
// ---------------------------------------------------------------------------

export const sourcePathSchema = z.string().superRefine((path, ctx) => {
  const problem = validateSourcePath(path);
  if (problem !== null) ctx.addIssue({ code: 'custom', message: problem });
});

export const sourceFileSchema = z.strictObject({
  path: sourcePathSchema,
  content: z.string(),
});
export type SourceFile = z.infer<typeof sourceFileSchema>;

export const executionRequestSchema = z
  .strictObject({
    /** Runtime adapter id, e.g. `java`. */
    language: z.string().regex(LANGUAGE_ID_PATTERN, 'language must be a lowercase adapter id'),
    files: z
      .array(sourceFileSchema)
      .min(1, 'at least one file is required')
      .max(MAX_FILES, `at most ${MAX_FILES} files are allowed`),
    /** File to run. Must be one of `files[].path`. Defaults to the adapter's entry file. */
    entry: sourcePathSchema.optional(),
    /** Text piped to the program's standard input. */
    stdin: z.string().optional(),
  })
  .superRefine((request, ctx) => {
    const seen = new Set<string>();
    for (const [index, file] of request.files.entries()) {
      if (seen.has(file.path)) {
        ctx.addIssue({
          code: 'custom',
          path: ['files', index, 'path'],
          message: `duplicate file path "${file.path}"`,
        });
      }
      seen.add(file.path);
    }
    // "a" and "a/b" cannot both exist: one needs "a" to be a file, the other a directory.
    for (const [index, file] of request.files.entries()) {
      const segments = file.path.split('/');
      for (let depth = 1; depth < segments.length; depth += 1) {
        if (seen.has(segments.slice(0, depth).join('/'))) {
          ctx.addIssue({
            code: 'custom',
            path: ['files', index, 'path'],
            message: `"${file.path}" conflicts with a file that has the same name as its folder`,
          });
          break;
        }
      }
    }

    // `string.length` (UTF-16 units) never exceeds the UTF-8 byte length, so it is a
    // cheap first check that avoids encoding obviously oversized input.
    let totalBytes = 0;
    let tooLarge = false;
    for (const file of request.files) {
      if (file.content.length > MAX_TOTAL_SOURCE_BYTES) {
        tooLarge = true;
        break;
      }
      totalBytes += utf8ByteLength(file.content);
      if (totalBytes > MAX_TOTAL_SOURCE_BYTES) {
        tooLarge = true;
        break;
      }
    }
    if (tooLarge) {
      ctx.addIssue({
        code: 'custom',
        path: ['files'],
        message: `total source size must be at most ${MAX_TOTAL_SOURCE_BYTES} bytes`,
        params: { apiCode: PAYLOAD_TOO_LARGE_ISSUE },
      });
    }

    if (
      request.stdin !== undefined &&
      (request.stdin.length > MAX_STDIN_BYTES || utf8ByteLength(request.stdin) > MAX_STDIN_BYTES)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['stdin'],
        message: `stdin must be at most ${MAX_STDIN_BYTES} bytes`,
        params: { apiCode: PAYLOAD_TOO_LARGE_ISSUE },
      });
    }

    if (request.entry !== undefined && !seen.has(request.entry)) {
      ctx.addIssue({
        code: 'custom',
        path: ['entry'],
        message: 'entry must be the path of one of the submitted files',
      });
    }
  });
export type ExecutionRequest = z.infer<typeof executionRequestSchema>;

// ---------------------------------------------------------------------------
// Result
// ---------------------------------------------------------------------------

export const EXECUTION_STATUSES = [
  'success',
  'compile_error',
  'runtime_error',
  'timeout',
  'memory_limit',
  'output_limit',
  'internal_error',
] as const;
export const executionStatusSchema = z.enum(EXECUTION_STATUSES);
export type ExecutionStatus = z.infer<typeof executionStatusSchema>;

export const compileResultSchema = z.strictObject({
  stdout: z.string(),
  stderr: z.string(),
  exitCode: z.number().int().nullable(),
  durationMs: z.number().nonnegative(),
});
export type CompileResult = z.infer<typeof compileResultSchema>;

export const executionResultSchema = z.strictObject({
  /** Execution id, also present in the gateway's audit log. */
  id: z.string(),
  language: z.string(),
  runtime: z.strictObject({ id: z.string(), version: z.string() }),
  status: executionStatusSchema,
  /** Program output of the run step (empty when the program never ran). */
  stdout: z.string(),
  stderr: z.string(),
  /** Exit code of the run step; `null` when the program never ran or the code is unknown. */
  exitCode: z.number().int().nullable(),
  /** Wall-clock duration of the run step in milliseconds (0 when it never ran). */
  durationMs: z.number().nonnegative(),
  /** Present for compiled languages once the compile step ran. */
  compile: compileResultSchema.optional(),
  /** True when any captured stream was cut at the adapter's output limit. */
  truncated: z.boolean(),
});
export type ExecutionResult = z.infer<typeof executionResultSchema>;

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export const API_ERROR_CODES = [
  'invalid_request',
  'unsupported_language',
  'payload_too_large',
  'rate_limited',
  'busy',
  'runtime_unavailable',
  'not_found',
  'internal_error',
] as const;
export const apiErrorCodeSchema = z.enum(API_ERROR_CODES);
export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;

export const apiErrorSchema = z.strictObject({
  error: z.strictObject({
    code: apiErrorCodeSchema,
    message: z.string(),
    /** Present on `rate_limited` and `busy`; mirrors the `Retry-After` header. */
    retryAfterSeconds: z.number().int().positive().optional(),
  }),
});
export type ApiError = z.infer<typeof apiErrorSchema>;

// ---------------------------------------------------------------------------
// Runtime catalogue
// ---------------------------------------------------------------------------

export const runtimeInfoSchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  version: z.string(),
  /** Default file name the lab should create for this runtime. */
  entryFile: z.string(),
  /** `unavailable` when the gateway has no working container runner. */
  status: z.enum(['available', 'unavailable']),
  /** Hello-world source for `entryFile`. */
  template: z.string(),
  /** False until the adapter has been run against a real container runtime. */
  verified: z.boolean(),
});
export type RuntimeInfo = z.infer<typeof runtimeInfoSchema>;

export const runtimesResponseSchema = z.strictObject({
  runtimes: z.array(runtimeInfoSchema),
});
export type RuntimesResponse = z.infer<typeof runtimesResponseSchema>;
