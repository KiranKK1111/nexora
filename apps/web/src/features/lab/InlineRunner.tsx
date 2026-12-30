'use client';

/**
 * A runnable piece of code that lives inside the page: edit it, run it in the
 * sandbox, see the result — without leaving for the lab. Lessons and the
 * landing page use it; "Open in the lab" hands the same code to the full IDE.
 */
import { useCallback, useRef, useState } from 'react';
import { CheckIcon, PlayIcon } from '@/features/shell/icons';
import { STATUS_TEXT } from './client';
import { Editor, type LineRange } from './Editor';
import { outputMatches } from './handoff';
import { problemsOf, useRunner } from './useRunner';

export interface InlineRunnerProps {
  /** File the code is saved as, e.g. Main.java. Also selects the editor language. */
  fileName: string;
  language: string;
  code: string;
  /** If given, the result is compared with this and the match is shown. */
  expectedOutput?: string;
  /** Called once when a run finishes cleanly and its output matches `expectedOutput`. */
  onMatch?: () => void;
  /** Extra controls for the header row, e.g. an "open in the lab" button. */
  actions?: React.ReactNode;
  /** Editor height in pixels (used when the runner is not filling its pane). */
  height?: number;
  /** On wide screens, fill the parent pane: the editor takes whatever height is left. */
  fill?: boolean;
  /** Lines to mark in the editor, e.g. the ones a note is about. */
  mark?: LineRange | null;
}

export function InlineRunner({ fileName, language, code, expectedOutput, onMatch, actions, height = 300, fill, mark }: InlineRunnerProps) {
  const [source, setSource] = useState(code);
  const [resetKey, setResetKey] = useState(0);
  const { state: run, start: startRun, reset: resetRun } = useRunner();
  const onMatchRef = useRef(onMatch);
  onMatchRef.current = onMatch;

  const start = useCallback(async () => {
    const result = await startRun({ language, files: [{ path: fileName, content: source }] });
    if (result && expectedOutput !== undefined && result.status === 'success' && outputMatches(result.stdout, expectedOutput)) onMatchRef.current?.();
  }, [startRun, language, fileName, source, expectedOutput]);

  const reset = () => {
    resetRun();
    setSource(code);
    setResetKey((k) => k + 1);
  };

  const result = run.phase === 'done' ? run.result : null;
  const matched = result && expectedOutput !== undefined ? result.status === 'success' && outputMatches(result.stdout, expectedOutput) : null;
  const errorText = result ? problemsOf(result) : '';
  const changed = source !== code;

  return (
    <div className={`frame${fill ? ' runner-fill' : ''}`}>
      <div className="frame-bar flex-none">
        <span className="mono !text-ink-2">{fileName}</span>
        <span className="flex items-center gap-2">
          {changed && (
            <button type="button" className="btn btn-sm btn-quiet !min-h-8" onClick={reset}>
              Reset
            </button>
          )}
          {actions}
          <button type="button" className="btn btn-sm btn-primary !min-h-8" onClick={start} disabled={run.phase === 'running'} title="Ctrl + Enter">
            <PlayIcon size={15} /> {run.phase === 'running' ? 'Running…' : 'Run'}
          </button>
        </span>
      </div>

      <div className="runner-body grid lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div style={{ ['--runner-h' as string]: `${height}px` }} className="runner-editor min-w-0 border-b border-line lg:border-b-0 lg:border-r">
          <Editor key={`${fileName}:${resetKey}`} path={fileName} value={source} onChange={setSource} onRun={start} mark={mark} />
        </div>

        <div className="runner-results flex min-w-0 flex-col gap-3 p-4" aria-live="polite" style={{ minHeight: Math.min(height, 200) }}>
          {run.phase === 'idle' && (
            <p className="my-auto text-center text-[15px] text-muted">
              Change anything, then press Run.
              <br />
              It compiles and runs on a real JVM.
            </p>
          )}
          {run.phase === 'running' && (
            <p className="my-auto flex items-center justify-center gap-3 text-[15px] text-ink-2">
              <span className="size-2.5 animate-pulse rounded-full bg-accent" />
              Compiling and running…
            </p>
          )}
          {run.phase === 'failed' && (
            <div className="my-auto rounded-xl border border-[color-mix(in_oklab,var(--nx-amber)_45%,var(--nx-line))] bg-[color-mix(in_oklab,var(--nx-amber)_8%,var(--nx-surface))] p-4 text-[14.5px]">
              <div className="font-semibold text-ink">This could not be run</div>
              <p className="mt-1 text-ink-2">
                {run.error.code === 'unreachable' ? 'The code runner is not available on this site right now. You can still read and edit the code.' : run.error.message}
                {run.error.retryAfterSeconds ? ` Try again in ${run.error.retryAfterSeconds} s.` : ''}
              </p>
            </div>
          )}
          {result && (
            <>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
                <span className="font-semibold" style={{ color: STATUS_TEXT[result.status].tone }}>
                  {STATUS_TEXT[result.status].label}
                </span>
                <span className="font-mono text-[12px] text-muted">
                  {result.compile ? `compile ${Math.round(result.compile.durationMs)} ms · ` : ''}run {Math.round(result.durationMs)} ms
                </span>
              </div>
              {result.stdout && <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-line bg-[var(--nx-stage)] p-3 font-mono text-[13px] leading-relaxed">{result.stdout.replace(/\n+$/, '')}</pre>}
              {errorText && <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-[color-mix(in_oklab,var(--nx-rose)_40%,var(--nx-line))] bg-[var(--nx-stage)] p-3 font-mono text-[12.5px] leading-relaxed text-tone-rose">{errorText.replace(/\n+$/, '')}</pre>}
              {!result.stdout && !errorText && <p className="text-[14.5px] text-muted">The program finished without printing anything.</p>}
              {matched !== null && (
                <p className={`flex items-center gap-2 text-[14.5px] font-semibold ${matched ? 'text-tone-green' : 'text-ink-2'}`}>
                  {matched && <CheckIcon size={18} />}
                  {matched ? 'That is the expected output.' : 'Not the expected output yet.'}
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
