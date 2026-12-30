'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ComponentType } from 'react';
import { routes } from '@/lib/routes';
import { SlidingThumb } from '@/ui/SlidingThumb';
import { CompassIcon, HomeIcon, TerminalIcon } from './icons';

interface Destination {
  href: string;
  label: string;
  icon: ComponentType<{ size?: number }>;
  /** The signal colour its icon takes when you are there. */
  hue: string;
  /** Path prefixes that count as "inside" this destination. */
  match: string[];
  /** Shown only in the phone tab bar, where the logo is not a home button people expect. */
  tabOnly?: boolean;
}

/**
 * The app's destinations. Subjects are deliberately not here: you reach them
 * through Learn, so the navigation stays the same however many subjects exist.
 */
const DESTINATIONS: Destination[] = [
  { href: routes.home(), label: 'Home', icon: HomeIcon, hue: 'violet', match: [], tabOnly: true },
  { href: routes.explore(), label: 'Learn', icon: CompassIcon, hue: 'blue', match: ['/explore', '/learn'] },
  { href: routes.lab(), label: 'Lab', icon: TerminalIcon, hue: 'green', match: ['/lab'] },
];

const isCurrent = (pathname: string, d: Destination) => (d.match.length === 0 ? pathname === '/' : d.match.some((m) => pathname.startsWith(m)));

/** `bar` is the pill group in the header; `tabs` is the bottom bar on phones. */
export function PrimaryNav({ variant }: { variant: 'bar' | 'tabs' }) {
  const pathname = usePathname();
  if (variant === 'tabs') {
    return (
      <nav aria-label="Main" className="app-tabbar">
        {DESTINATIONS.map((d) => (
          <Link key={d.href} href={d.href} data-hue={d.hue} aria-current={isCurrent(pathname, d) ? 'page' : undefined}>
            <d.icon size={20} />
            {d.label}
          </Link>
        ))}
      </nav>
    );
  }
  return (
    <nav aria-label="Main" className="nav hidden md:flex">
      <SlidingThumb watch={pathname} />
      {DESTINATIONS.filter((d) => !d.tabOnly).map((d) => (
        <Link key={d.href} href={d.href} data-hue={d.hue} aria-current={isCurrent(pathname, d) ? 'page' : undefined} className="nav-link">
          <d.icon size={17} />
          {d.label}
        </Link>
      ))}
    </nav>
  );
}
