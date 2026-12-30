'use client';

/**
 * Code editor. CodeMirror 6 is loaded on demand, only where code is edited, so no
 * lesson page pays for it. Until it arrives (or if it fails to load) a plain
 * textarea does the same job, so the lab is never unusable.
 */
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';

export interface EditorProps {
  /** File path; decides the language and identifies the document. */
  path: string;
  value: string;
  onChange: (value: string) => void;
  /** Ctrl/⌘ + Enter. */
  onRun?: () => void;
  /** 1-based, inclusive lines to mark and scroll to; null clears the mark. */
  mark?: LineRange | null;
  /** For showing text that is not (yet) the file's: see {@link EditorHandle}. */
  ref?: Ref<EditorHandle>;
}

export interface EditorHandle {
  /**
   * Show `text` in the editor without it counting as an edit: nothing is reported
   * through `onChange` and nothing is redrawn outside the editor. `null` puts the
   * file's own text back. Used to show a class being renamed while its file's new
   * name is still being typed.
   */
  preview: (text: string | null) => void;
}

export interface LineRange {
  from: number;
  to: number;
}

/** "4" or "6-8" (as written in lesson notes) to a range. */
export function parseLines(lines: string): LineRange {
  const [a, b] = lines.split('-').map(Number);
  return { from: a ?? 1, to: b ?? a ?? 1 };
}

type Stream = (typeof import('@codemirror/language'))['StreamLanguage'];
/** Syntax highlighting for a file, by its extension. Each grammar is fetched only when a file of that kind is opened. */
async function syntaxFor(path: string, stream: Stream) {
  const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
  switch (ext) {
    case 'java':
      return (await import('@codemirror/lang-java')).java();
    case 'py':
      return (await import('@codemirror/lang-python')).python();
    case 'js':
    case 'mjs':
      return (await import('@codemirror/lang-javascript')).javascript();
    case 'ts':
      return (await import('@codemirror/lang-javascript')).javascript({ typescript: true });
    case 'c':
    case 'h':
    case 'cpp':
    case 'cc':
    case 'cxx':
    case 'hpp':
      return (await import('@codemirror/lang-cpp')).cpp();
    case 'rs':
      return (await import('@codemirror/lang-rust')).rust();
    case 'php':
      return (await import('@codemirror/lang-php')).php();
    case 'go':
      return (await import('@codemirror/lang-go')).go();
    case 'rb':
      return stream.define((await import('@codemirror/legacy-modes/mode/ruby')).ruby);
    case 'sh':
      return stream.define((await import('@codemirror/legacy-modes/mode/shell')).shell);
    case 'swift':
      return stream.define((await import('@codemirror/legacy-modes/mode/swift')).swift);
    case 'kt':
      return stream.define((await import('@codemirror/legacy-modes/mode/clike')).kotlin);
    case 'cs':
      return stream.define((await import('@codemirror/legacy-modes/mode/clike')).csharp);
    case 'dart':
      return stream.define((await import('@codemirror/legacy-modes/mode/clike')).dart);
    default:
      return [];
  }
}

export function Editor({ path, value, onChange, onRun, mark = null, ref }: EditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const latest = useRef({ onChange, onRun, value });
  latest.current = { onChange, onRun, value };
  const applyMark = useRef<((range: LineRange | null) => void) | null>(null);
  // What the editor itself last reported, and a way to replace its text from outside.
  const reported = useRef(value);
  const replaceText = useRef<((text: string) => void) | null>(null);
  useImperativeHandle(ref, () => ({ preview: (text) => replaceText.current?.(text ?? reported.current) }), []);
  // The grammar depends on the kind of file, not on its name: renaming Main.java to Shop.java keeps the editor.
  const kind = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
  const wanted = useRef(mark);
  wanted.current = mark;

  useEffect(() => {
    let disposed = false;
    let destroy: (() => void) | undefined;

    (async () => {
      const [{ Annotation, EditorState, StateEffect, StateField, Transaction }, view, commands, language, { tags }] = await Promise.all([import('@codemirror/state'), import('@codemirror/view'), import('@codemirror/commands'), import('@codemirror/language'), import('@lezer/highlight')]);
      const lang = await syntaxFor(path, language.StreamLanguage);
      if (disposed || !host.current) return;

      const highlight = language.HighlightStyle.define([
        { tag: [tags.keyword, tags.modifier, tags.controlKeyword, tags.operatorKeyword], color: 'var(--nx-code-keyword)' },
        { tag: [tags.string, tags.special(tags.string), tags.character], color: 'var(--nx-code-string)' },
        { tag: [tags.number, tags.bool, tags.null], color: 'var(--nx-code-number)' },
        { tag: [tags.comment, tags.lineComment, tags.blockComment], color: 'var(--nx-code-comment)', fontStyle: 'italic' },
        { tag: [tags.typeName, tags.className, tags.namespace], color: 'var(--nx-code-type)' },
        { tag: [tags.annotation, tags.meta], color: 'var(--nx-code-annotation)' },
      ]);
      const theme = view.EditorView.theme({
        '&': { height: '100%', backgroundColor: 'var(--nx-stage)', color: 'var(--nx-text)', fontSize: '14px' },
        '&.cm-focused': { outline: 'none' },
        '.cm-scroller': { fontFamily: 'var(--nx-font-mono)', lineHeight: '1.65' },
        '.cm-content': { padding: '12px 0', caretColor: 'var(--nx-accent)' },
        '.cm-gutters': { backgroundColor: 'var(--nx-stage)', color: 'var(--nx-muted)', border: 'none', paddingLeft: '6px' },
        '.cm-activeLine': { backgroundColor: 'color-mix(in oklab, var(--nx-accent) 8%, transparent)' },
        '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--nx-text)' },
        '.cm-cursor': { borderLeftColor: 'var(--nx-accent)' },
        '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': { backgroundColor: 'color-mix(in oklab, var(--nx-accent) 30%, transparent) !important' },
        '.cm-nx-mark': { backgroundColor: 'color-mix(in oklab, var(--nx-amber) 17%, transparent)', boxShadow: 'inset 3px 0 0 var(--nx-amber)' },
        '.cm-matchingBracket': { backgroundColor: 'color-mix(in oklab, var(--nx-accent-2) 28%, transparent)', outline: 'none' },
      });

      // Marks a change that came from outside the editor (a rename, a preview): not the learner's edit, so not reported.
      const fromOutside = Annotation.define<boolean>();

      // Lines a lesson note points at: a decoration set, changed only through one effect.
      const setMark = StateEffect.define<LineRange | null>();
      const markField = StateField.define({
        create: () => view.Decoration.none,
        update(marks, tr) {
          let next = marks.map(tr.changes);
          for (const effect of tr.effects) {
            if (!effect.is(setMark)) continue;
            const range = effect.value;
            if (!range) next = view.Decoration.none;
            else {
              const last = Math.min(range.to, tr.state.doc.lines);
              const lines = [];
              for (let n = Math.max(1, range.from); n <= last; n++) lines.push(view.Decoration.line({ class: 'cm-nx-mark' }).range(tr.state.doc.line(n).from));
              next = view.Decoration.set(lines);
            }
          }
          return next;
        },
        provide: (field) => view.EditorView.decorations.from(field),
      });

      const editor = new view.EditorView({
        parent: host.current,
        state: EditorState.create({
          doc: latest.current.value,
          extensions: [
            view.lineNumbers(),
            view.highlightActiveLine(),
            view.highlightActiveLineGutter(),
            view.drawSelection(),
            commands.history(),
            language.indentOnInput(),
            language.bracketMatching(),
            language.indentUnit.of('    '),
            EditorState.tabSize.of(4),
            language.syntaxHighlighting(highlight),
            markField,
            lang,
            theme,
            view.keymap.of([
              {
                key: 'Mod-Enter',
                run: () => {
                  latest.current.onRun?.();
                  return true;
                },
              },
              commands.indentWithTab,
              ...commands.defaultKeymap,
              ...commands.historyKeymap,
            ]),
            view.EditorView.contentAttributes.of({ 'aria-label': `Editor: ${path}` }),
            view.EditorView.updateListener.of((update) => {
              if (!update.docChanged || update.transactions.some((tr) => tr.annotation(fromOutside))) return;
              reported.current = update.state.doc.toString();
              latest.current.onChange(reported.current);
            }),
          ],
        }),
      });
      // Only the part that differs is replaced, so the view, the cursor and the highlighting around it stay put.
      // Kept out of undo history: undoing a rename's change would leave the class and its file disagreeing.
      replaceText.current = (text) => {
        const now = editor.state.doc.toString();
        if (now === text) return;
        const shorter = Math.min(now.length, text.length);
        let start = 0;
        while (start < shorter && now.charCodeAt(start) === text.charCodeAt(start)) start++;
        let end = 0;
        while (end < shorter - start && now.charCodeAt(now.length - 1 - end) === text.charCodeAt(text.length - 1 - end)) end++;
        editor.dispatch({ changes: { from: start, to: now.length - end, insert: text.slice(start, text.length - end) }, annotations: [fromOutside.of(true), Transaction.addToHistory.of(false)] });
      };
      applyMark.current = (range) => {
        const line = range ? editor.state.doc.line(Math.min(Math.max(1, range.from), editor.state.doc.lines)) : null;
        editor.dispatch({ effects: line ? [setMark.of(range), view.EditorView.scrollIntoView(line.from, { y: 'center' })] : [setMark.of(null)] });
      };
      if (wanted.current) applyMark.current(wanted.current);
      destroy = () => {
        applyMark.current = null;
        replaceText.current = null;
        editor.destroy();
      };
      setReady(true);
    })().catch(() => {
      // Leave the textarea fallback in place.
    });

    return () => {
      disposed = true;
      destroy?.();
      setReady(false);
    };
    // One editor per file and kind of file. A rename that keeps the extension does not rebuild it.
  }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps

  // Text changed from outside (a rename that also renamed the class, for example): put it in the editor.
  // A change the editor itself reported is the same string, so this is a comparison and nothing more;
  // so is a rename the editor was already previewing.
  useEffect(() => {
    if (value === reported.current) return;
    reported.current = value;
    replaceText.current?.(value);
  }, [value]);

  useEffect(() => {
    applyMark.current?.(mark);
  }, [mark?.from, mark?.to]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="relative h-full min-h-[120px]">
      <div ref={host} className="absolute inset-0 overflow-hidden" hidden={!ready} />
      {!ready && (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              onRun?.();
            }
          }}
          spellCheck={false}
          aria-label={`Editor: ${path}`}
          className="absolute inset-0 resize-none bg-[var(--nx-stage)] p-4 font-mono text-[14px] leading-[1.65] text-ink outline-none"
        />
      )}
    </div>
  );
}
