'use client';

import { useState, type ReactNode } from 'react';
import type { Hue } from '@/features/catalog/hues';

export interface ModeDemo {
  id: string;
  label: string;
  blurb: string;
  hue: Hue;
  icon: ReactNode;
  /** The working demo shown when this mode is chosen. */
  content: ReactNode;
}

/**
 * The four ways into a concept, as four tabs over one large frame. Choosing a
 * tab swaps in that mode's real, working demo — so the page shows the product
 * instead of describing it. Knows nothing about what the demos are.
 */
export function ModeSwitcher({ modes }: { modes: ModeDemo[] }) {
  const [active, setActive] = useState(modes[0]?.id ?? '');
  const current = modes.find((m) => m.id === active) ?? modes[0];
  if (!current) return null;
  return (
    <div>
      <div role="tablist" aria-label="Ways to learn a concept" className="mode-tabs">
        {modes.map((m, i) => (
          <button key={m.id} type="button" role="tab" id={`mode-tab-${m.id}`} aria-selected={m.id === current.id} aria-controls="mode-panel" data-hue={m.hue} onClick={() => setActive(m.id)} className="mode-tab">
            <span className="tile">{m.icon}</span>
            <span className="min-w-0 text-left">
              <span className="mode-tab-label">
                <span className="mode-tab-n">{i + 1}</span>
                {m.label}
              </span>
              <span className="mode-tab-blurb">{m.blurb}</span>
            </span>
          </button>
        ))}
      </div>
      <div key={current.id} id="mode-panel" role="tabpanel" aria-labelledby={`mode-tab-${current.id}`} data-hue={current.hue} className="mode-panel swap-in">
        {current.content}
      </div>
    </div>
  );
}
