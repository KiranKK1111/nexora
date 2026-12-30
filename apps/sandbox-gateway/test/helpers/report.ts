import type { RawExecution } from '../../src/runners/runner';

export type SectionValue = string | number | Uint8Array;

/** Frame sections exactly like the supervisor script does (raw encoding). */
export function frame(sections: ReadonlyArray<readonly [string, SectionValue]>, end = true): Buffer {
  const parts: Buffer[] = [];
  for (const [name, value] of sections) {
    const payload = typeof value === 'object' ? Buffer.from(value) : Buffer.from(String(value), 'utf8');
    parts.push(Buffer.from(`@@NX ${name} ${payload.length}\n`, 'ascii'), payload, Buffer.from('\n'));
  }
  if (end) parts.push(Buffer.from('@@NX end 0\n\n', 'ascii'));
  return Buffer.concat(parts);
}

export interface ReportSpec {
  format?: 'raw' | 'base64';
  unpackCode?: number;
  compile?: { code: number; ms?: number; out?: SectionValue; err?: SectionValue; outCut?: boolean; errCut?: boolean };
  run?: { code: number; ms?: number; out?: SectionValue; err?: SectionValue; outCut?: boolean; errCut?: boolean };
  oom?: boolean;
  scriptErr?: string;
}

/** A complete, well-formed report with the same section order as the real script. */
export function report(spec: ReportSpec = {}): Buffer {
  const sections: Array<readonly [string, SectionValue]> = [
    ['format', spec.format ?? 'raw'],
    ['unpack.code', spec.unpackCode ?? 0],
  ];
  for (const phase of ['compile', 'run'] as const) {
    const data = spec[phase];
    if (data === undefined) continue;
    sections.push(
      [`${phase}.code`, data.code],
      [`${phase}.ms`, data.ms ?? 5],
      [`${phase}.out`, data.out ?? ''],
      [`${phase}.out.truncated`, data.outCut === true ? 1 : 0],
      [`${phase}.err`, data.err ?? ''],
      [`${phase}.err.truncated`, data.errCut === true ? 1 : 0],
    );
  }
  sections.push(['oom', spec.oom === true ? 1 : 0], ['script.err', spec.scriptErr ?? ''], ['script.err.truncated', 0]);
  return frame(sections);
}

export function rawExecution(reportBytes: Uint8Array, overrides: Partial<RawExecution> = {}): RawExecution {
  return {
    report: reportBytes,
    reportOverflow: false,
    oomKilled: false,
    deadlineExceeded: false,
    ...overrides,
  };
}
