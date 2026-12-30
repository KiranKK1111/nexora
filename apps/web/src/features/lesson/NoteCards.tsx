'use client';

/**
 * The Notes view: a grid of cards, three to a row. A card opens its section in
 * a window that takes the size of what it holds, so a short list is a small
 * window and a comparison table a wide one. The learner's own notes are cards
 * in the same grid, written in a notepad that opens the same way.
 */
import { Dialog } from 'radix-ui';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { notesStore, NOTE_LIMITS, useLessonNotes, type UserNote } from '@/features/progress/notesStore';
import { ArrowLeft, ArrowRight, CloseIcon } from '@/features/shell/icons';
import { useLesson } from './LessonClient';

export interface NoteSection {
  id: string;
  title: string;
  /** One line on the card saying what is inside: "5 mistakes", "Three depths". */
  meta: string;
  hue: string;
  /** What stands in the card's tile: a count, or an icon. */
  mark: ReactNode;
  /** A section that needs room sideways (a table). */
  wide?: boolean;
  content: ReactNode;
}

type Open = { kind: 'section'; id: string } | { kind: 'note'; id: string | null } | null;

const day = (at: number) => new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }).format(at);

const PencilMark = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m4 20 1-4.5L16.5 4a2.1 2.1 0 0 1 3 3L8 18.5z" />
    <path d="m14.5 6 3 3" />
  </svg>
);

export function NoteCards({ sections }: { sections: NoteSection[] }) {
  const { subject, concept, note, send } = useLesson();
  const lesson = `${subject}/${concept}`;
  const notes = useLessonNotes(lesson);
  const [open, setOpen] = useState<Open>(null);
  // The notepad says whether it may be closed: it may have text that has not been saved.
  const mayClose = useRef<(() => boolean) | null>(null);

  // A lesson used to hold one note, kept with its progress. It becomes the first note here, once.
  const moved = useRef(false);
  useEffect(() => {
    if (moved.current || !note) return;
    moved.current = true;
    if (note.trim()) notesStore.save(lesson, { title: '', body: note });
    send({ type: 'note', value: '' });
  }, [note, lesson, send]);

  const at = open?.kind === 'section' ? sections.findIndex((s) => s.id === open.id) : -1;
  const section = at >= 0 ? sections[at] : undefined;
  const editing = open?.kind === 'note' && open.id ? notes.find((n) => n.id === open.id) : undefined;
  const full = notes.length >= NOTE_LIMITS.perLesson;
  const close = () => setOpen(null);

  return (
    <div className="note-wrap">
      <ul className="note-grid">
        {sections.map((s) => (
          <li key={s.id}>
            <button type="button" className="note-card" data-hue={s.hue} onClick={() => setOpen({ kind: 'section', id: s.id })}>
              <span className="flex items-start justify-between gap-2">
                <span className="tile">{s.mark}</span>
                <span className="note-card-go" aria-hidden="true">
                  <ArrowRight size={15} />
                </span>
              </span>
              <span className="mt-auto block min-w-0">
                <span className="block text-[16.5px] font-semibold leading-snug">{s.title}</span>
                <span className="mt-1 block truncate text-[13.5px] text-muted">{s.meta}</span>
              </span>
            </button>
          </li>
        ))}
        {notes.map((n) => (
          <li key={n.id}>
            <button type="button" className="note-card is-own" data-hue="amber" onClick={() => setOpen({ kind: 'note', id: n.id })}>
              <span className="flex items-start justify-between gap-2">
                <span className="tile">
                  <PencilMark />
                </span>
                <span className="tag" data-hue="amber">
                  Your note · {day(n.updatedAt)}
                </span>
              </span>
              <span className="mt-auto block min-w-0">
                <span className="block truncate text-[16.5px] font-semibold leading-snug">{n.title}</span>
                <span className="mt-1 block truncate text-[13.5px] text-muted">{n.body.trim().split('\n').slice(n.body.trim().split('\n')[0]?.trim() === n.title ? 1 : 0).join(' ').trim() || 'Open to read or change it'}</span>
              </span>
            </button>
          </li>
        ))}
        <li>
          <button type="button" className="note-card is-new" disabled={full} onClick={() => setOpen({ kind: 'note', id: null })}>
            <span className="note-card-plus" aria-hidden="true">
              +
            </span>
            <span className="block text-[15.5px] font-semibold">Write a note</span>
            <span className="block text-[13px] text-muted">{full ? `${NOTE_LIMITS.perLesson} notes is the most a lesson can hold` : 'Opens a notepad. Saved with this lesson, in this browser.'}</span>
          </button>
        </li>
      </ul>

      <Dialog.Root
        open={open !== null}
        onOpenChange={(next) => {
          if (!next && (mayClose.current?.() ?? true)) close();
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="note-overlay" />
          {section && (
            <Dialog.Content className="note-modal" data-hue={section.hue} data-wide={section.wide || undefined} aria-describedby={undefined}>
              <header className="note-modal-head">
                <span className="tile">{section.mark}</span>
                <div className="min-w-0 flex-1">
                  <Dialog.Title className="truncate text-[19px] font-bold leading-tight tracking-[-0.01em]">{section.title}</Dialog.Title>
                  <p className="truncate text-[13px] text-muted">{section.meta}</p>
                </div>
                <Dialog.Close className="note-icon-btn" aria-label="Close">
                  <CloseIcon size={17} />
                </Dialog.Close>
              </header>
              <div key={section.id} className="note-modal-body">
                {section.content}
              </div>
              {sections.length > 1 && (
                <footer className="note-modal-foot">
                  <button type="button" className="btn btn-sm btn-quiet" disabled={at === 0} onClick={() => setOpen({ kind: 'section', id: (sections[at - 1] as NoteSection).id })}>
                    <ArrowLeft size={15} /> {at > 0 ? (sections[at - 1] as NoteSection).title : 'Previous'}
                  </button>
                  <span className="flex-none text-[12.5px] tabular-nums text-muted">
                    {at + 1} of {sections.length}
                  </span>
                  <button type="button" className="btn btn-sm btn-quiet" disabled={at === sections.length - 1} onClick={() => setOpen({ kind: 'section', id: (sections[at + 1] as NoteSection).id })}>
                    {at < sections.length - 1 ? (sections[at + 1] as NoteSection).title : 'Next'} <ArrowRight size={15} />
                  </button>
                </footer>
              )}
            </Dialog.Content>
          )}
          {open?.kind === 'note' && <Notepad key={open.id ?? 'new'} lesson={lesson} note={editing} mayClose={mayClose} onDone={close} />}
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}

/**
 * Writing a note. What is typed is this component's own state, so a keystroke
 * redraws the notepad and nothing behind it. Nothing is kept until Save.
 */
function Notepad({ lesson, note, mayClose, onDone }: { lesson: string; note?: UserNote; mayClose: RefObject<(() => boolean) | null>; onDone: () => void }) {
  const [title, setTitle] = useState(note?.title ?? '');
  const [body, setBody] = useState(note?.body ?? '');
  const [asking, setAsking] = useState<'leave' | 'delete' | null>(null);
  const dirty = title !== (note?.title ?? '') || body !== (note?.body ?? '');
  const empty = !body.trim() && !title.trim();

  // Closing by Escape, the backdrop or the cross asks first when there is unsaved text.
  useEffect(() => {
    mayClose.current = () => {
      if (!dirty) return true;
      setAsking('leave');
      return false;
    };
    return () => {
      mayClose.current = null;
    };
  }, [dirty, mayClose]);

  const leave = () => {
    mayClose.current = null;
    onDone();
  };
  const save = () => {
    if (empty) return;
    notesStore.save(lesson, { id: note?.id, title, body });
    leave();
  };

  return (
    <Dialog.Content
      className="note-modal is-pad"
      data-hue="amber"
      aria-describedby={undefined}
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'Enter')) {
          e.preventDefault();
          save();
        }
      }}
    >
      <header className="note-modal-head">
        <span className="tile">
          <PencilMark />
        </span>
        <div className="min-w-0 flex-1">
          <Dialog.Title className="sr-only">{note ? 'Change your note' : 'Write a note'}</Dialog.Title>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={NOTE_LIMITS.title} placeholder="Title (optional)" aria-label="Title" autoComplete="off" className="note-title-input" />
        </div>
        <Dialog.Close className="note-icon-btn" aria-label="Close">
          <CloseIcon size={17} />
        </Dialog.Close>
      </header>
      <div className="note-modal-body">
        <textarea autoFocus={!note} value={body} onChange={(e) => setBody(e.target.value)} maxLength={NOTE_LIMITS.body} placeholder="Write what you want to remember about this lesson." aria-label="Your note" spellCheck className="note-paper" />
      </div>
      <footer className="note-modal-foot">
        {asking === 'leave' ? (
          <>
            <span className="min-w-0 text-[14px] text-ink-2">You have changes that are not saved.</span>
            <span className="flex flex-none items-center gap-2">
              <button type="button" className="btn btn-sm btn-quiet" onClick={leave}>
                Discard them
              </button>
              <button type="button" className="btn btn-sm btn-primary" onClick={save} disabled={empty}>
                Save
              </button>
            </span>
          </>
        ) : asking === 'delete' ? (
          <>
            <span className="min-w-0 text-[14px] text-ink-2">Delete this note? It cannot be brought back.</span>
            <span className="flex flex-none items-center gap-2">
              <button type="button" className="btn btn-sm btn-quiet" onClick={() => setAsking(null)}>
                Keep it
              </button>
              <button
                type="button"
                className="btn btn-sm note-danger"
                onClick={() => {
                  if (note) notesStore.remove(lesson, note.id);
                  leave();
                }}
              >
                Delete
              </button>
            </span>
          </>
        ) : (
          <>
            <span className="flex min-w-0 items-center gap-3 text-[12.5px] tabular-nums text-muted">
              {note && (
                <button type="button" className="btn btn-sm btn-quiet" onClick={() => setAsking('delete')}>
                  Delete
                </button>
              )}
              <span className="truncate">
                {body.length.toLocaleString()} of {NOTE_LIMITS.body.toLocaleString()} characters{note ? ` · saved ${day(note.updatedAt)}` : ''}
              </span>
            </span>
            <span className="flex flex-none items-center gap-2">
              <button type="button" className="btn btn-sm btn-quiet" onClick={() => (dirty ? setAsking('leave') : leave())}>
                Cancel
              </button>
              <button type="button" className="btn btn-sm btn-primary" onClick={save} disabled={empty || !dirty} title="Ctrl + S">
                Save note
              </button>
            </span>
          </>
        )}
      </footer>
    </Dialog.Content>
  );
}
