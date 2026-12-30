'use client';

/**
 * The Coding Lab, laid out as an IDE: files on the left, the editor beside
 * them, results underneath. It fills the app window and never scrolls it.
 *
 * A workspace can hold files in any language the lab knows. Each file is run
 * from its own row, by the sandbox runtime for its language; a new file comes
 * with a working starter. "VS Code" (the switch is in the app header) opens a
 * full workspace for real projects.
 */
import Link from 'next/link';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { progressStore } from '@/features/progress/store';
import { ArrowLeft, CheckIcon, CloseIcon, PlayIcon, PlusIcon } from '@/features/shell/icons';
import { HeaderSlot } from '@/features/shell/HeaderSlot';
import { SlidingThumb } from '@/ui/SlidingThumb';
import { RichText } from '@/lib/RichText';
import { routes } from '@/lib/routes';
import { STATUS_TEXT } from './client';
import { Editor, type EditorHandle } from './Editor';
import { outputMatches } from './handoff';
import { FileBadge, LanguagePicker } from './LanguagePicker';
import { baseOf, belongsTo, extensionOf, freshName, languageOf, type LabLanguage } from './languages';
import { fileNameProblem, useLabWorkspace, type LabWorkspaceState } from './useLabWorkspace';
import { problemsOf, useRunner, type RunState } from './useRunner';
import { useRuntimes, type RuntimeState } from './useRuntimes';
import { VsCodeWorkspace } from './VsCodeWorkspace';
import { useVsCodeWindows, WindowMenu } from './vscodeWindows';

type Mode = 'quick' | 'vscode';
type BottomTab = 'output' | 'problems' | 'input' | 'task';

export function LabWorkspace() {
  const lab = useLabWorkspace();
  const { ws, activeFile } = lab;
  const runtimes = useRuntimes();
  const runner = useRunner();
  const [mode, setMode] = useState<Mode>('quick');
  // VS Code is started the first time it is asked for, and then kept: its windows survive a visit to Quick run.
  const [vsOpened, setVsOpened] = useState(false);
  const vs = useVsCodeWindows(vsOpened && lab.ready, ws.origin);
  const choose = (next: Mode) => {
    if (next === 'vscode') setVsOpened(true);
    setMode(next);
  };
  const [bottom, setBottom] = useState<BottomTab>('output');
  // The file the last run was started from, so the result says what it is the result of.
  const [ranPath, setRanPath] = useState<string | null>(null);

  /** The sandbox runtime that runs files of this language, if one is up. */
  const runtimeFor = useCallback(
    (language: LabLanguage | undefined) => (runtimes.state.phase === 'ready' && language?.runtime ? runtimes.state.runtimes.find((r) => r.id === language.runtime && r.status === 'available') : undefined),
    [runtimes.state],
  );
  const busy = runner.state.phase === 'running';

  const run = useCallback(
    async (path: string) => {
      const language = languageOf(path);
      const runtime = runtimeFor(language);
      if (!language || !runtime || busy) return;
      lab.select(path);
      setRanPath(path);
      setBottom('output');
      // A program is the file that was run and every other file of its language.
      const result = await runner.start({ language: runtime.id, files: ws.files.filter((f) => belongsTo(language, f.path)), entry: path, stdin: ws.stdin || undefined });
      if (!result) return;
      if (problemsOf(result) && !result.stdout) setBottom('problems');
      // An exercise counts as practised when the learner's own program produced the expected output.
      if (ws.origin?.kind === 'exercise' && ws.expectedOutput !== undefined && result.status === 'success' && outputMatches(result.stdout, ws.expectedOutput)) {
        progressStore.record(ws.origin.subject, ws.origin.concept, { type: 'practice' }, ws.origin.req);
      }
    },
    [busy, lab, runner, runtimeFor, ws],
  );

  // The explorer is given the file names only, as one stable array, so typing in the editor does not redraw it.
  const pathKey = ws.files.map((f) => f.path).join('\n');
  const paths = useMemo(() => pathKey.split('\n'), [pathKey]);
  const filesRef = useRef(ws.files);
  filesRef.current = ws.files;

  /** A new file of this language, with its starter. Returns its name so the explorer can offer to change it. */
  const create = useCallback(
    (language: LabLanguage) => {
      const { path, base } = freshName(language, filesRef.current.map((f) => f.path));
      lab.addFile(path, language.starter(base));
      return path;
    },
    [lab.addFile], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // Each file keeps one editor for its whole life, whatever it is called.
  const editorIds = useRef(new Map<string, number>());
  const nextEditorId = useRef(1);
  const editorIdOf = (path: string) => {
    if (!editorIds.current.has(path)) editorIds.current.set(path, nextEditorId.current++);
    return editorIds.current.get(path) as number;
  };

  /** Rename a file; where the name is part of the program (a Java class), the code follows. */
  const rename = useCallback(
    (from: string, to: string) => {
      const file = filesRef.current.find((f) => f.path === from);
      const language = languageOf(to);
      const content = file && language?.rename && extensionOf(from) === extensionOf(to) ? language.rename(file.content, baseOf(from), baseOf(to)) : undefined;
      const id = editorIds.current.get(from);
      if (id !== undefined) {
        editorIds.current.delete(from);
        editorIds.current.set(to, id);
      }
      lab.renameFile(from, to, content);
    },
    [lab.renameFile], // eslint-disable-line react-hooks/exhaustive-deps
  );
  /**
   * While a file's new name is being typed, show what the rename would do to its code. Always worked
   * out from the file's real text and real name, never from the previous keystroke, so a half-typed
   * name cannot damage anything. It goes straight to the editor: no state changes, nothing is redrawn.
   */
  const editorRef = useRef<EditorHandle>(null);
  const activeRef = useRef(ws.active);
  activeRef.current = ws.active;
  const previewRename = useCallback((from: string, to: string | null) => {
    const file = filesRef.current.find((f) => f.path === from);
    const language = languageOf(from);
    if (!file || !language?.rename || from !== activeRef.current) return;
    editorRef.current?.preview(to !== null && extensionOf(to) === extensionOf(from) ? language.rename(file.content, baseOf(from), baseOf(to)) : null);
  }, []);
  const runnable = useCallback((language: LabLanguage | undefined) => Boolean(runtimeFor(language)), [runtimeFor]);
  // `run` changes whenever the code does; the explorer gets one that never changes, so it stays memoised.
  const runRef = useRef(run);
  runRef.current = run;
  const runFile = useCallback((path: string) => void runRef.current(path), []);

  const result = runner.state.phase === 'done' ? runner.state.result : null;
  // An example may end in an exception on purpose, so only its output is compared; an exercise must also finish cleanly.
  const matched = result && ws.expectedOutput !== undefined ? outputMatches(result.stdout, ws.expectedOutput) && (ws.origin?.kind !== 'exercise' || result.status === 'success') : null;
  const activeLanguage = activeFile ? languageOf(activeFile.path) : undefined;
  const activeRuntime = runtimeFor(activeLanguage);
  const lessonHref = ws.origin ? `${routes.concept(ws.origin.subject, ws.origin.phase, ws.origin.concept)}#${ws.origin.kind === 'exercise' ? 'exercise' : 'code'}` : null;

  const modeSwitch = (
    <div role="tablist" aria-label="Lab mode" className="seg flex-none">
      <SlidingThumb watch={mode} />
      {(
        [
          ['quick', 'Quick run'],
          ['vscode', 'VS Code'],
        ] as const
      ).map(([id, label]) => (
        <button key={id} type="button" role="tab" aria-selected={mode === id} onClick={() => choose(id)} className="seg-item">
          {label}
        </button>
      ))}
    </div>
  );
  const windowMenu = mode === 'vscode' && vs.reach === 'up' ? <WindowMenu vs={vs} /> : null;
  const tabs: [BottomTab, string][] = [
    ['output', 'Output'],
    ['problems', result && problemsOf(result) ? 'Problems · 1' : 'Problems'],
    ['input', 'Input'],
    ...(ws.origin ? ([['task', ws.origin.kind === 'exercise' ? 'Exercise' : 'From the lesson']] as [BottomTab, string][]) : []),
  ];

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* In the app header, just before the theme button: the way back to the lesson, the open VS Code windows, the mode switch. */}
      <HeaderSlot place="end">
        {lessonHref && (
          <Link href={lessonHref} className="btn btn-sm">
            <ArrowLeft size={15} /> Back to the lesson
          </Link>
        )}
        <span className="hidden min-w-0 items-center gap-2 sm:flex">
          {windowMenu}
          {modeSwitch}
        </span>
      </HeaderSlot>
      <div className="flex flex-none items-center justify-center gap-2 border-b border-line p-1.5 sm:hidden">
        {windowMenu}
        {modeSwitch}
      </div>

      {vsOpened && (
        <div className="min-h-0 flex-1" hidden={mode !== 'vscode'}>
          <VsCodeWorkspace vs={vs} />
        </div>
      )}
      {mode === 'quick' && (
        <>
          <div className="ide">
            <Explorer paths={paths} active={ws.active} busy={busy} ranPath={ranPath} runnable={runnable} onSelect={lab.select} onCreate={create} onAdd={lab.addFile} onRename={rename} onPreviewRename={previewRename} onRemove={lab.removeFile} onRun={runFile} />

            <div className="ide-bar">
              <div role="tablist" aria-label="Open files" className="ide-tabs">
                {ws.files.map((f) => (
                  <button key={f.path} type="button" role="tab" aria-selected={f.path === ws.active} onClick={() => lab.select(f.path)} className="ide-tab">
                    <FileBadge path={f.path} size={16} />
                    {f.path}
                  </button>
                ))}
              </div>
            </div>

            <section aria-label="Editor" className="ide-editor">
              <div className="min-h-0 flex-1">{lab.ready && activeFile && <Editor ref={editorRef} key={`${editorIdOf(activeFile.path)}:${ws.origin?.concept ?? ''}`} path={activeFile.path} value={activeFile.content} onChange={lab.edit} onRun={() => void run(activeFile.path)} />}</div>
            </section>

            <section aria-label="Results" className="ide-bottom">
              <div role="tablist" aria-label="Result panels" className="ide-tabs">
                {tabs.map(([id, label]) => (
                  <button key={id} type="button" role="tab" aria-selected={bottom === id} onClick={() => setBottom(id)} className="ide-tab">
                    {label}
                  </button>
                ))}
              </div>
              <div className="pane-scroll min-h-0 flex-1 p-3" aria-live="polite">
                {bottom === 'input' ? (
                  <textarea value={ws.stdin} onChange={(e) => lab.setStdin(e.target.value)} spellCheck={false} aria-label="Standard input" placeholder="Text your program reads from standard input (optional)" className="h-full min-h-20 w-full resize-none bg-transparent font-mono text-[13.5px] leading-relaxed text-ink outline-none placeholder:text-muted" />
                ) : bottom === 'task' && ws.origin ? (
                  <TaskPanel ws={ws} matched={matched} offline={runtimes.state.phase === 'offline'} />
                ) : (
                  <div className="grid gap-2.5">
                    {bottom === 'output' && matched !== null && <Verdict matched={matched} exercise={ws.origin?.kind === 'exercise'} />}
                    <ResultView run={runner.state} tab={bottom === 'problems' ? 'problems' : 'output'} runtime={runtimes.state} onRecheck={runtimes.recheck} matched={matched} expected={ws.expectedOutput} />
                  </div>
                )}
              </div>
            </section>
          </div>

          <StatusBar runtime={runtimes.state} run={runner.state} name={activeRuntime ? `${activeRuntime.name} ${activeRuntime.version}` : activeLanguage ? `no runtime for ${activeLanguage.name} yet` : 'plain file'} files={ws.files.length} ran={ranPath} />
        </>
      )}
    </div>
  );
}

/** Whether what the program printed is what the lesson expects. Said once, where the output is. */
function Verdict({ matched, exercise }: { matched: boolean; exercise: boolean }) {
  return (
    <p key={String(matched)} className="pop-in flex items-center gap-2 text-[14px] font-semibold" data-hue={matched ? 'green' : 'amber'} style={{ color: 'color-mix(in oklab, var(--hue) 70%, var(--nx-text))' }}>
      {matched ? <CheckIcon size={17} /> : <span className="domain-dot" />}
      {matched ? (exercise ? 'Solved. It is recorded as practised.' : 'Your output matches the lesson.') : 'Not the expected output yet.'}
    </p>
  );
}

interface ExplorerProps {
  paths: string[];
  active: string;
  busy: boolean;
  ranPath: string | null;
  runnable: (language: LabLanguage | undefined) => boolean;
  onSelect: (path: string) => void;
  /** Creates a file of the language and returns its name. */
  onCreate: (language: LabLanguage) => string;
  onAdd: (path: string) => void;
  onRename: (from: string, to: string) => void;
  /** The name being typed for `from`; null when it is not (or no longer) a usable name. */
  onPreviewRename: (from: string, to: string | null) => void;
  onRemove: (path: string) => void;
  onRun: (path: string) => void;
}

/**
 * The field a file name is typed into. The text is this component's own state, so a keystroke redraws
 * this field and nothing else: not the file list, not the editor. Each usable name is passed on as it
 * is typed (`onType`), which is how a Java class follows its file's name letter by letter.
 */
function NameField({ initial, taken, onType, onCommit, onCancel, onProblem }: { initial: string; taken: readonly { path: string }[]; onType: (name: string | null) => void; onCommit: (name: string) => void; onCancel: () => void; onProblem: (problem: string | null) => void }) {
  const [text, setText] = useState(initial);
  const typed = text.trim();
  const problem = typed && typed !== initial ? fileNameProblem(typed, taken) : null;
  // Enter, Escape and leaving the field can each end the naming; only the first one counts.
  const over = useRef(false);
  useEffect(() => onProblem(problem), [problem]); // eslint-disable-line react-hooks/exhaustive-deps
  const cancel = () => {
    if (over.current) return;
    over.current = true;
    onCancel();
  };
  const commit = () => {
    if (over.current) return;
    if (!typed || typed === initial) return cancel();
    if (problem) return;
    over.current = true;
    onCommit(typed);
  };
  // Select the name without its extension, which is what one usually wants to change.
  const selectBase = (input: HTMLInputElement) => input.setSelectionRange(0, input.value.lastIndexOf('.') > 0 ? input.value.lastIndexOf('.') : input.value.length);
  return (
    <span className="flex min-w-0 flex-1 items-center gap-[9px] py-[3px] pl-2">
      <FileBadge path={typed || initial || 'file'} />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          commit();
        }}
        className="min-w-0 flex-1"
      >
        <input
          autoFocus
          value={text}
          onChange={(e) => {
            const next = e.target.value;
            setText(next);
            const name = next.trim();
            onType(name && name !== initial && !fileNameProblem(name, taken) ? name : null);
          }}
          onKeyDown={(e) => e.key === 'Escape' && cancel()}
          onBlur={commit}
          onFocus={(e) => selectBase(e.currentTarget)}
          placeholder="notes.txt"
          aria-label={initial ? `New name for ${initial}` : 'File name'}
          aria-invalid={Boolean(problem)}
          spellCheck={false}
          autoComplete="off"
          className="file-name-input"
        />
      </form>
    </span>
  );
}

/**
 * The files of the workspace. Each row runs its file, renames it (double-click
 * or F2; a new file starts in this state so it can be named straight away) and
 * removes it. Memoised on the file names, so it is not redrawn while code is typed;
 * the name being typed lives in {@link NameField}, so the list is not redrawn while a name is either.
 */
const Explorer = memo(function Explorer({ paths, active, busy, ranPath, runnable, onSelect, onCreate, onAdd, onRename, onPreviewRename, onRemove, onRun }: ExplorerProps) {
  // One name is being typed at a time: a new plain file's (null), or the new name of an existing one.
  const [naming, setNaming] = useState<{ of: string | null } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const others = useMemo(() => paths.filter((p) => p !== naming?.of).map((path) => ({ path })), [paths, naming?.of]);
  // Renaming opens the file, so the code that follows the name is the code on screen.
  const startNaming = (path: string) => {
    onSelect(path);
    setNaming({ of: path });
  };
  const stopNaming = () => {
    setNaming(null);
    setProblem(null);
  };
  const nameField = naming && (
    <NameField
      key={naming.of ?? ''}
      initial={naming.of ?? ''}
      taken={others}
      onProblem={setProblem}
      onType={(name) => naming.of && onPreviewRename(naming.of, name)}
      onCommit={(name) => {
        if (naming.of) onRename(naming.of, name);
        else onAdd(name);
        stopNaming();
      }}
      onCancel={() => {
        if (naming.of) onPreviewRename(naming.of, null);
        stopNaming();
      }}
    />
  );
  return (
    <aside aria-label="Files" className="ide-explorer">
      <div className="flex h-[46px] flex-none items-center justify-between border-b border-line pl-3 pr-2 text-[12.5px] font-semibold text-muted">
        Files
        <LanguagePicker runnable={runnable} onPick={(language) => setNaming({ of: onCreate(language) })} onPlain={() => setNaming({ of: null })}>
          <button type="button" className="btn btn-sm btn-quiet btn-icon !min-h-7 !w-7" aria-label="New file" title="New file">
            <PlusIcon size={16} />
          </button>
        </LanguagePicker>
      </div>
      <ul className="pane-scroll min-h-0 flex-1 p-1.5">
        {paths.map((path) => {
          const language = languageOf(path);
          const canRun = runnable(language);
          const editing = naming?.of === path;
          return (
            <li key={path} className="file-row" aria-current={path === active}>
              {editing ? (
                nameField
              ) : (
                <button type="button" onClick={() => onSelect(path)} onDoubleClick={() => startNaming(path)} onKeyDown={(e) => e.key === 'F2' && startNaming(path)} className="file-open" title="Double-click or press F2 to rename">
                  <FileBadge path={path} />
                  <span className="truncate">{path}</span>
                </button>
              )}
              {!editing && paths.length > 1 && (
                <button type="button" onClick={() => onRemove(path)} aria-label={`Delete ${path}`} title="Delete" className="file-act file-remove">
                  <CloseIcon size={13} />
                </button>
              )}
              {/* Run keeps its place while the name is edited, so the field never sits over it. */}
              {language && (
                <button type="button" onClick={() => onRun(path)} disabled={!canRun || busy || editing} aria-label={`Run ${path}`} title={canRun ? `Run ${path}` : `${language.name} cannot be run here yet`} className="file-act file-run" data-running={(busy && ranPath === path) || undefined}>
                  <PlayIcon size={13} />
                </button>
              )}
            </li>
          );
        })}
        {naming && naming.of === null && <li className="file-row">{nameField}</li>}
        {problem && <li className="px-2 pt-1 text-[12px] text-tone-rose">{problem}</li>}
      </ul>
    </aside>
  );
});

/** What the lesson asked for, for code that came from a lesson. */
function TaskPanel({ ws, matched, offline }: { ws: LabWorkspaceState; matched: boolean | null; offline: boolean }) {
  if (!ws.origin) return null;
  const isExercise = ws.origin.kind === 'exercise';
  return (
    <div className="grid max-w-[80ch] gap-3">
      {ws.prompt ? <RichText text={ws.prompt} className="!text-[15px]" /> : <p className="text-[15px] text-ink-2">Change the program and run it. Nothing here is graded.</p>}
      {ws.expectedOutput !== undefined && (
        <div>
          <div className="text-[12.5px] font-semibold text-muted">It should print</div>
          <pre className="mt-1.5 whitespace-pre-wrap break-words rounded-xl border border-line bg-[var(--nx-stage)] p-3 font-mono text-[13px] text-ink">{ws.expectedOutput.replace(/\n+$/, '')}</pre>
        </div>
      )}
      {matched !== null && <Verdict matched={matched} exercise={isExercise} />}
      {isExercise && offline && (
        <div className="rounded-xl border border-line p-3 text-[14px] text-ink-2">
          <p>The sandbox is unavailable, so the result cannot be checked here. If you solved it on your own machine, you can record that yourself.</p>
          <button type="button" className="btn btn-sm mt-2.5" onClick={() => ws.origin && progressStore.record(ws.origin.subject, ws.origin.concept, { type: 'practice' }, ws.origin.req)}>
            Mark as practised
          </button>
        </div>
      )}
    </div>
  );
}

function ResultView({ run, tab, runtime, onRecheck, matched, expected }: { run: RunState; tab: 'output' | 'problems'; runtime: RuntimeState; onRecheck: () => void; matched: boolean | null; expected?: string }) {
  if (runtime.phase === 'offline') {
    return (
      <div className="text-[14px] text-ink-2">
        <p className="font-semibold text-ink">Code cannot be run from this page right now.</p>
        <p className="mt-1 max-w-[70ch]">{runtime.reason} You can still edit, and your files are saved in this browser. Programs only ever run in the isolated sandbox, never in the page.</p>
        <button type="button" className="btn btn-sm mt-3" onClick={onRecheck}>
          Check again
        </button>
      </div>
    );
  }
  if (run.phase === 'idle') return <p className="text-[14px] text-muted">{tab === 'output' ? 'Run the program to see what it prints.' : 'Compiler errors and exceptions appear here.'}</p>;
  if (run.phase === 'running') {
    return (
      <p className="flex items-center gap-2.5 text-[14px] text-ink-2">
        <span className="size-2 animate-pulse rounded-full bg-accent" /> Compiling and running in the sandbox…
      </p>
    );
  }
  if (run.phase === 'failed') {
    return (
      <p className="text-[14px] text-ink-2">
        <span className="font-semibold text-ink">The program was not run. </span>
        {run.error.message}
        {run.error.retryAfterSeconds ? ` Try again in ${run.error.retryAfterSeconds} s.` : ''}
      </p>
    );
  }
  const { result } = run;
  const problems = problemsOf(result);
  if (tab === 'problems') return problems ? <pre className="whitespace-pre-wrap break-words font-mono text-[13px] leading-relaxed text-tone-rose">{problems}</pre> : <p className="text-[14px] text-muted">No problems.</p>;
  return (
    <div className="grid gap-2.5">
      {result.stdout ? <pre className="whitespace-pre-wrap break-words font-mono text-[13px] leading-relaxed text-ink">{result.stdout.replace(/\n+$/, '')}</pre> : <p className="text-[14px] text-muted">{problems ? 'Nothing was printed. See Problems.' : 'The program finished without printing anything.'}</p>}
      {result.truncated && <p className="text-[13px] text-tone-amber">The output was cut at the limit.</p>}
    </div>
  );
}

function StatusBar({ runtime, run, name, files, ran }: { runtime: RuntimeState; run: RunState; name: string; files: number; ran: string | null }) {
  const live = runtime.phase === 'ready';
  const result = run.phase === 'done' ? run.result : null;
  return (
    <div className="flex h-7 flex-none items-center gap-4 border-t border-line bg-surface px-3 font-mono text-[12px] text-muted">
      <span className="flex items-center gap-1.5">
        <span className={`size-2 rounded-full ${live ? 'bg-tone-green' : runtime.phase === 'checking' ? 'bg-tone-amber' : 'bg-tone-rose'}`} />
        {runtime.phase === 'checking' ? 'checking sandbox' : live ? `sandbox ready · ${name}` : 'sandbox offline'}
      </span>
      {result && (
        <span style={{ color: STATUS_TEXT[result.status].tone }}>
          {ran ? `${ran}: ` : ''}
          {STATUS_TEXT[result.status].label.toLowerCase()}
          <span className="text-muted">
            {' '}
            · {result.compile ? `compile ${Math.round(result.compile.durationMs)} ms · ` : ''}run {Math.round(result.durationMs)} ms{result.exitCode !== null ? ` · exit ${result.exitCode}` : ''}
          </span>
        </span>
      )}
      <span className="ml-auto hidden sm:inline">
        {files} file{files === 1 ? '' : 's'} · Ctrl + Enter runs
      </span>
    </div>
  );
}
