'use client';

import { useLayoutEffect, useRef } from 'react';

const CURRENT = '[aria-current="page"], [aria-pressed="true"], [aria-selected="true"]';

/**
 * The highlight that slides to the current item of a navigation or a
 * segmented switch. Put it inside the (position: relative) container, as a
 * sibling of the items; it finds the current one by its ARIA state and moves
 * there. `watch` is whatever value changes when the choice does.
 */
export function SlidingThumb({ watch }: { watch: unknown }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const thumb = ref.current;
    const root = thumb?.parentElement;
    if (!thumb || !root) return;
    const place = () => {
      const current = root.querySelector<HTMLElement>(CURRENT);
      if (!current || current.offsetWidth === 0) {
        thumb.style.opacity = '0';
        return;
      }
      thumb.style.width = `${current.offsetWidth}px`;
      thumb.style.height = `${current.offsetHeight}px`;
      thumb.style.transform = `translate(${current.offsetLeft}px, ${current.offsetTop}px)`;
      thumb.style.opacity = '1';
    };
    place();
    // The first placement is instant; later ones glide.
    const raf = requestAnimationFrame(() => thumb.classList.add('is-live'));
    const observer = new ResizeObserver(place);
    observer.observe(root);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [watch]);
  return <span ref={ref} className="thumb" aria-hidden="true" />;
}
