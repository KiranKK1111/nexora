'use client';

import { useEffect } from 'react';
import { defaultRegistry } from '@nexora/runtime-contracts';
import { CodePanel } from '@nexora/visualization-engine/react';
import { problemsOf, useRunner } from '@/features/lab/useRunner';
import { PlayIcon } from '@/features/shell/icons';

/**
 * The code a walkthrough is about, with its output directly underneath — the
 * only place output appears. While you step, the panel shows what the program
 * has printed so far; Run executes the whole program in the sandbox and shows
 * what it really prints. Moving to another step returns to "so far".
 *
 * Whether Run is offered is the language's own call (a fragment cannot run),
 * unless the lesson says the program needs something this page cannot give it.
 */
export function WalkthroughCode({ code, language, highlight, step, stepOutput, tracksOutput, canRun = true }: { code: string; language: string; highlight?: number[]; step: number; stepOutput?: string; tracksOutput: boolean; canRun?: boolean }) {
  const adapter = defaultRegistry.get(language);
  // Where this source has to live to run: null for a fragment, a package path or another class name when the code needs one.
  const file = adapter && canRun ? (adapter.programFile ? adapter.programFile(code) : adapter.entryFile) : null;
  const runnable = file !== null;
  const { state, start, reset } = useRunner();
  useEffect(() => reset(), [step, reset]);

  const run = () => file && void start({ language, files: [{ path: file, content: code }], entry: file });

  let note = '';
  let body: React.ReactNode;
  let tone: 'plain' | 'bad' | 'quiet' = 'plain';
  if (state.phase === 'running') {
    note = 'running in the sandbox';
    body = 'Compiling and running…';
    tone = 'quiet';
  } else if (state.phase === 'done') {
    const { result } = state;
    const problems = problemsOf(result);
    const out = result.stdout.replace(/\n+$/, '');
    note = result.status === 'success' ? `real run, ${Math.round(result.durationMs)} ms` : 'real run, did not finish cleanly';
    body = out || problems || 'The program finished without printing anything.';
    tone = !out && problems ? 'bad' : out ? 'plain' : 'quiet';
    if (out && problems) body = `${out}\n${problems}`;
  } else if (state.phase === 'failed') {
    note = 'not run';
    body = state.error.message;
    tone = 'quiet';
  } else if (tracksOutput) {
    const text = stepOutput?.replace(/\n+$/, '') ?? '';
    note = 'so far, at this step';
    body = text || 'nothing printed yet';
    tone = text ? 'plain' : 'quiet';
  } else {
    body = 'Press Run to see what this program prints.';
    tone = 'quiet';
  }

  return (
    <div className="wt-code">
      <CodePanel
        code={code}
        language={language}
        highlight={highlight}
        title="Code"
        actions={
          runnable ? (
            <button type="button" className="btn btn-sm btn-primary" onClick={run} disabled={state.phase === 'running'}>
              <PlayIcon size={13} /> {state.phase === 'running' ? 'Running…' : 'Run'}
            </button>
          ) : undefined
        }
      />
      {(runnable || tracksOutput) && (
        <div className="wt-out" aria-live="polite">
          <div className="wt-out-head">
            <span>Output</span>
            {note && <span className="wt-out-note">{note}</span>}
          </div>
          <pre key={`${state.phase}:${step}`} className="wt-out-body" data-tone={tone}>
            {body}
          </pre>
        </div>
      )}
    </div>
  );
}
