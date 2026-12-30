'use client';

import { Popover } from 'radix-ui';
import { useState, type ReactNode } from 'react';
import { FileIcon } from '@/features/shell/icons';
import { LANGUAGES, languageOf, type LabLanguage } from './languages';

/** A file's badge: its language's mark on its colour, or a plain sheet for anything else. */
export function FileBadge({ path, size = 20 }: { path: string; size?: number }) {
  const language = languageOf(path);
  if (!language) return <FileIcon size={size - 4} className="flex-none text-muted" />;
  return <LanguageBadge language={language} size={size} />;
}

export function LanguageBadge({ language, size = 20 }: { language: LabLanguage; size?: number }) {
  return (
    <span className="lang-badge" style={{ width: size, height: size, background: language.color, color: language.ink, fontSize: language.mark.length > 2 ? size * 0.4 : size * 0.5 }} aria-hidden="true">
      {language.mark}
    </span>
  );
}

/**
 * "New file": every language the lab knows, each with whether it can be run
 * here. Choosing one creates a file with the right extension and a working
 * starter. A plain, named file is one more choice at the bottom.
 */
export function LanguagePicker({ children, runnable, onPick, onPlain }: { children: ReactNode; runnable: (language: LabLanguage) => boolean; onPick: (language: LabLanguage) => void; onPlain: () => void }) {
  const [open, setOpen] = useState(false);
  const choose = (act: () => void) => {
    setOpen(false);
    act();
  };
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>{children}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className="lang-picker" side="bottom" align="start" sideOffset={8} collisionPadding={10}>
          <div className="lang-picker-title">New file</div>
          <div className="lang-picker-grid">
            {LANGUAGES.map((language) => (
              <button key={language.id} type="button" className="lang-option" onClick={() => choose(() => onPick(language))}>
                <LanguageBadge language={language} size={26} />
                <span className="min-w-0">
                  <span className="block truncate text-[14.5px] font-semibold">{language.name}</span>
                  <span className="block text-[12px] text-muted">{runnable(language) ? `.${language.ext} · runs here` : `.${language.ext} · edit only for now`}</span>
                </span>
              </button>
            ))}
          </div>
          <button type="button" className="lang-option mt-1 w-full" onClick={() => choose(onPlain)}>
            <span className="lang-badge" style={{ width: 26, height: 26, background: 'var(--nx-surface-3)', color: 'var(--nx-text-2)' }} aria-hidden="true">
              <FileIcon size={15} />
            </span>
            <span className="text-[14.5px] font-semibold">Another file, named by you</span>
          </button>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
