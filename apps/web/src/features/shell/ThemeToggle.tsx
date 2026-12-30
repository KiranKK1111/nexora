'use client';

import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Tooltip } from '@/ui/Tooltip';
import { MoonIcon, SunIcon } from './icons';

type Theme = 'dark' | 'light';
export const THEME_KEY = 'nexora:theme';

/**
 * Runs before first paint (inlined in <head>) so a saved light theme never
 * flashes dark, and marks the document as script-enabled for reveal effects.
 */
export const themeBootScript = `(function(){var d=document.documentElement;d.classList.add('js');try{var t=localStorage.getItem('${THEME_KEY}');if(t==='light'||t==='dark')d.dataset.theme=t;}catch(e){}})();`;

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>('dark');
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
  }, []);

  const toggle = () => {
    const root = document.documentElement;
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    const apply = () => {
      root.dataset.theme = next;
      setTheme(next);
    };
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // The choice still applies for this visit.
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const rect = button.current?.getBoundingClientRect();
    if (!document.startViewTransition || reduced || !rect) return apply();

    // The new theme is revealed in a circle that grows from the button to the farthest corner.
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    root.classList.add('theme-switching');
    const transition = document.startViewTransition(() => flushSync(apply));
    transition.ready
      .then(() =>
        root.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
          { duration: 620, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', pseudoElement: '::view-transition-new(root)' },
        ),
      )
      .catch(() => undefined);
    transition.finished.finally(() => root.classList.remove('theme-switching'));
  };

  const label = `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`;
  return (
    <Tooltip label={label}>
      <button ref={button} type="button" onClick={toggle} className="btn btn-icon theme-btn" aria-label={label}>
        <span key={theme} className="theme-icon">
          {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
        </span>
      </button>
    </Tooltip>
  );
}
