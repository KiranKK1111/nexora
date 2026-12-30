'use client';

import type { Walkthrough as WalkthroughData } from '@nexora/curriculum-schema';
import { Walkthrough } from '@/features/lesson/Walkthrough';

/**
 * The landing page's preview is not a mock-up: it is a real lesson's
 * walkthrough, rendered by the same engine the lesson pages use.
 */
export function HeroDemo({ data, language, title }: { data: WalkthroughData; language: string; title?: string }) {
  return <Walkthrough data={data} language={language} title={title} autoPlay />;
}
