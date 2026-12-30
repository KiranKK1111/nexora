'use client';

import type { Player, PlayerState } from '@nexora/visualization-engine';

/**
 * Where you are in a walkthrough: one numbered dot per step on a line, each
 * with its name. Finished steps are filled, the line to the next step fills
 * while the walkthrough is playing, and any dot can be clicked.
 */
export function StepTimeline({ state, player, labels, dwellMs }: { state: PlayerState; player: Player; labels: string[]; dwellMs: number }) {
  const { index, count, playing } = state;
  // With many steps there is no room for a name under every dot, so only the current one is named.
  const dense = count > 8;
  return (
    <nav className="wt-timeline" aria-label="Steps" data-dense={dense || undefined}>
      <div className="wt-timeline-head">
        <span>In this walkthrough</span>
        <span className="truncate" aria-live="polite">
          Step {index + 1} of {count}
          {dense ? `: ${labels[index] ?? ''}` : ''}
        </span>
      </div>
      <ol style={{ ['--n' as string]: count, ['--dwell' as string]: `${Math.round(dwellMs)}ms` }}>
        {labels.map((label, i) => (
          <li key={i} className={i < index ? 'is-done' : i === index ? 'is-current' : undefined} data-playing={(i === index && playing) || undefined}>
            <button type="button" onClick={() => player.goTo(i)} aria-current={i === index ? 'step' : undefined} aria-label={`Step ${i + 1}: ${label}`} title={label}>
              <span className="wt-dot">{i + 1}</span>
              <span className="wt-dot-label">{label}</span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
