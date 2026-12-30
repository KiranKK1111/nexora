'use client';

/**
 * Motion pieces for the landing page. Each one drives CSS through a custom
 * property from a single animation frame callback, listens passively, cleans
 * up after itself and does nothing when the visitor asked for reduced motion.
 */
import { useEffect, useRef, type ReactNode } from 'react';

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A thin bar at the top of the page pane that fills as the page is read. */
export function ScrollProgress() {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = bar.current;
    const scroller = el?.closest<HTMLElement>('.pane-scroll');
    if (!el || !scroller) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const max = scroller.scrollHeight - scroller.clientHeight;
      el.style.transform = `scaleX(${max > 0 ? scroller.scrollTop / max : 0})`;
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <div className="pointer-events-none sticky top-0 z-20 h-0" aria-hidden="true">
      <div ref={bar} className="h-[3px] origin-left" data-spectrum style={{ transform: 'scaleX(0)' }} />
    </div>
  );
}

/** Tilts its content a few degrees toward the pointer, like a card held in the hand. */
export function Tilt({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced() || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    let frame = 0;
    let x = 0;
    let y = 0;
    const apply = () => {
      frame = 0;
      el.style.setProperty('--tilt-x', `${(-y * 5).toFixed(2)}deg`);
      el.style.setProperty('--tilt-y', `${(x * 6).toFixed(2)}deg`);
    };
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      x = (e.clientX - r.left) / r.width - 0.5;
      y = (e.clientY - r.top) / r.height - 0.5;
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const onLeave = () => {
      x = 0;
      y = 0;
      if (!frame) frame = requestAnimationFrame(apply);
    };
    el.addEventListener('pointermove', onMove, { passive: true });
    el.addEventListener('pointerleave', onLeave, { passive: true });
    return () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
      cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <div ref={ref} className={`tilt ${className ?? ''}`}>
      <div className="tilt-inner">{children}</div>
    </div>
  );
}
