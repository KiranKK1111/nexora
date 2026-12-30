import Link from 'next/link';
import type { ReactNode } from 'react';
import { routes, SITE } from '@/lib/routes';
import { HEADER_SLOT_END_ID, HEADER_SLOT_ID } from './HeaderSlot';
import { Logo } from './icons';
import { PrimaryNav } from './NavLinks';
import { ResumeChip } from './ResumeChip';
import { SearchPalette } from './SearchPalette';
import { ThemeToggle } from './ThemeToggle';

/** The one bar that stays put: identity, the two destinations, resume, search, theme. */
export function Header() {
  return (
    <header className="app-header">
      <div className="flex h-full items-center gap-3 px-3 sm:px-4">
        <Link href={routes.home()} className="brand" aria-label={`${SITE.name} home`}>
          <Logo size={32} live />
          <span>{SITE.name}</span>
        </Link>
        <PrimaryNav variant="bar" />
        <div id={HEADER_SLOT_ID} className="header-slot" />
        <div className="ml-auto flex min-w-0 items-center gap-2">
          <ResumeChip />
          <div id={HEADER_SLOT_END_ID} className="contents" />
          <SearchPalette />
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}

/**
 * A page that reads top to bottom. It scrolls inside the app window — the
 * window itself never does — and carries the footer at its end.
 */
export function ScrollPage({ children }: { children: ReactNode }) {
  return (
    <div className="pane-scroll" tabIndex={-1}>
      {children}
      <footer className="border-t border-line">
        <div className="container-nx flex flex-col gap-3 py-8 text-[14.5px] sm:flex-row sm:items-center sm:justify-between">
          <span className="flex items-center gap-2.5 font-display text-[17px] font-bold tracking-tight">
            <Logo size={26} />
            {SITE.name}
          </span>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2 text-ink-2">
            <Link href={routes.explore()} className="hover:text-ink">
              Subjects
            </Link>
            <Link href={routes.lab()} className="hover:text-ink">
              Coding lab
            </Link>
          </nav>
          <span className="text-muted">{SITE.tagline}</span>
        </div>
      </footer>
    </div>
  );
}
