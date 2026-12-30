import type { LogLevel } from './config';

export type LogFields = Readonly<Record<string, unknown>>;
export type LogSink = (line: string) => void;

export interface Logger {
  debug(message: string, fields?: LogFields): void;
  info(message: string, fields?: LogFields): void;
  warn(message: string, fields?: LogFields): void;
  error(message: string, fields?: LogFields): void;
  /** True when `debug` lines are emitted; lets callers skip building costly fields. */
  readonly debugEnabled: boolean;
}

const ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 };

export const stdoutSink: LogSink = (line) => {
  process.stdout.write(`${line}\n`);
};

/**
 * One JSON object per line. `JSON.stringify` escapes newlines and control
 * characters, so a hostile value can never forge a second log line.
 */
export function createLogger(level: LogLevel, sink: LogSink = stdoutSink): Logger {
  const threshold = ORDER[level];
  const emit = (name: Exclude<LogLevel, 'silent'>, message: string, fields?: LogFields): void => {
    if (ORDER[name] < threshold) return;
    sink(JSON.stringify({ time: new Date().toISOString(), level: name, message, ...fields }));
  };
  return {
    debug: (message, fields) => emit('debug', message, fields),
    info: (message, fields) => emit('info', message, fields),
    warn: (message, fields) => emit('warn', message, fields),
    error: (message, fields) => emit('error', message, fields),
    debugEnabled: threshold <= ORDER.debug,
  };
}

export const silentLogger: Logger = createLogger('silent', () => undefined);
