'use client';

import Link from 'next/link';
import { useProgress } from '@/features/progress/store';
import { routes } from '@/lib/routes';
import { PlayIcon } from './icons';

/** "Pick up where you left off", always one click away. Renders nothing until there is somewhere to go. */
export function ResumeChip() {
  const last = useProgress().last;
  if (!last) return null;
  return (
    <Link href={routes.concept(last.subject, last.phase, last.concept)} className="chip-link" title={`Continue: ${last.title}`}>
      <span className="chip-link-dot">
        <PlayIcon size={12} />
      </span>
      <span className="truncate">
        <span className="text-muted">Continue</span> {last.title}
      </span>
    </Link>
  );
}
