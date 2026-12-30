'use client';

/**
 * Search palette (Ctrl/⌘ K, or "/").
 * The index is a static JSON file fetched once, on first open, so pages that
 * never search never pay for it. Matching is a small in-memory scorer.
 */
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { routes } from '@/lib/routes';
import { SearchIcon } from './icons';

export interface SearchEntry {
  /** title */
  t: string;
  /** summary */
  s: string;
  /** url */
  u: string;
  /** breadcrumb: subject › phase */
  p: string;
  /** kind: concept status, or "phase" / "subject" */
  k: string;
}

let indexPromise: Promise<SearchEntry[]> | null = null;
const loadIndex = () =>
  (indexPromise ??= fetch(routes.searchIndex())
    .then((r) => (r.ok ? (r.json() as Promise<SearchEntry[]>) : Promise.reject(new Error(String(r.status)))))
    .catch((err) => {
      indexPromise = null;
      throw err;
    }));

export function scoreEntry(entry: SearchEntry, terms: string[]): number {
  const title = entry.t.toLowerCase();
  const rest = `${entry.s} ${entry.p}`.toLowerCase();
  let score = 0;
  for (const term of terms) {
    if (title === term) score += 12;
    else if (title.startsWith(term)) score += 8;
    else if (new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(title)) score += 6;
    else if (title.includes(term)) score += 4;
    else if (rest.includes(term)) score += 1;
    else return 0;
  }
  return score + (entry.k === 'outline' ? 0 : 0.5);
}

export function SearchPalette() {
  const router = useRouter();
  const inLab = usePathname().startsWith('/lab');
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [entries, setEntries] = useState<SearchEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState(0);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const deferred = useDeferredValue(query);

  const show = useCallback(() => {
    setOpen(true);
    setFailed(false);
    loadIndex().then(setEntries, () => setFailed(true));
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest?.('input, textarea, [contenteditable="true"], .cm-editor');
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) {
        e.preventDefault();
        show();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [show]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      inputRef.current?.focus();
    } else if (!open && dialog.open) dialog.close();
  }, [open]);

  const results = useMemo(() => {
    if (!entries) return [];
    const terms = deferred.toLowerCase().split(/\s+/).filter(Boolean);
    if (terms.length === 0) return entries.filter((e) => e.k === 'interactive').slice(0, 8);
    return entries
      .map((entry) => ({ entry, score: scoreEntry(entry, terms) }))
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 12)
      .map((r) => r.entry);
  }, [entries, deferred]);

  useEffect(() => setActive(0), [deferred]);

  const go = (entry: SearchEntry | undefined) => {
    if (!entry) return;
    setOpen(false);
    setQuery('');
    router.push(entry.u);
  };

  // The lab is for writing code, not for looking lessons up: no search box there.
  if (inLab) return null;

  return (
    <>
      <button type="button" onClick={show} className="search-trigger" aria-label="Search lessons">
        <SearchIcon size={16} className="flex-none" />
        <span className="hidden flex-1 text-left sm:inline">Search lessons</span>
        <kbd className="kbd hidden sm:inline">Ctrl K</kbd>
      </button>

      <dialog
        ref={dialogRef}
        onClose={() => setOpen(false)}
        onClick={(e) => e.target === dialogRef.current && setOpen(false)}
        className="palette m-auto mt-[12vh] w-[min(640px,calc(100vw-24px))] p-0"
        aria-label="Search"
      >
        <div className="flex items-center gap-3 border-b border-line px-4">
          <SearchIcon size={18} className="text-muted" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActive((i) => Math.min(results.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActive((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter') go(results[active]);
            }}
            placeholder="Search concepts, phases and topics"
            className="h-14 flex-1 bg-transparent text-[16px] outline-none placeholder:text-muted"
            role="combobox"
            aria-expanded="true"
            aria-controls="search-results"
            aria-activedescendant={results[active] ? `search-result-${active}` : undefined}
            autoComplete="off"
            spellCheck={false}
          />
          <kbd className="kbd">Esc</kbd>
        </div>

        <ul id="search-results" role="listbox" className="max-h-[52vh] overflow-y-auto p-2">
          {failed && <li className="px-3 py-6 text-center text-sm text-muted">The search index could not be loaded. Check your connection and try again.</li>}
          {!failed && !entries && <li className="px-3 py-6 text-center text-sm text-muted">Loading the index…</li>}
          {!failed && entries && results.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">No lesson matches “{deferred}”. Try a shorter or more general term.</li>}
          {!failed && entries && results.length > 0 && !deferred.trim() && <li className="px-3 pb-1.5 pt-2 text-[13px] font-semibold text-muted">Lessons with a step-through animation</li>}
          {results.map((entry, i) => (
            <li key={entry.u} id={`search-result-${i}`} role="option" aria-selected={i === active}>
              <button
                type="button"
                onClick={() => go(entry)}
                onMouseMove={() => setActive(i)}
                className={`flex w-full flex-col items-start gap-0.5 rounded-xl px-3 py-2.5 text-left transition-colors ${i === active ? 'bg-surface-2' : ''}`}
              >
                <span className="flex w-full items-center gap-2">
                  <span className="truncate font-semibold">{entry.t}</span>
                  {entry.k === 'interactive' && (
                    <span className="badge" style={{ ['--tone' as string]: 'var(--nx-cyan)' }}>
                      interactive
                    </span>
                  )}
                  {entry.k === 'outline' && <span className="badge">outline</span>}
                </span>
                <span className="font-mono text-[11.5px] text-muted">{entry.p}</span>
              </button>
            </li>
          ))}
        </ul>
      </dialog>
    </>
  );
}
