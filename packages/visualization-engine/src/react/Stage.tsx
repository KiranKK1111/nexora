'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Metric, Scene } from '../schema';
import { toIsometric } from '../layout/iso';
import { FlowView } from './views';

/**
 * Every kind of picture is drawn by the one isometric renderer. Flow scenes go
 * to it as they are; the others are first turned into the same nodes, wires and
 * floor tiles (see layout/iso.ts).
 */
function SceneView({ scene, camera, whole, reveal }: { scene: Scene; camera?: boolean; whole?: boolean; reveal?: readonly string[] }) {
  const flow = useMemo(() => toIsometric(scene), [scene]);
  // Step-by-step reveal is worked out for flow scenes; the other kinds already add their own parts as they go.
  return <FlowView scene={flow} camera={camera} whole={whole} reveal={scene.kind === 'flow' ? reveal : undefined} />;
}

const NUMBER = /^(-?\d+(?:\.\d+)?)(.*)$/s;

/**
 * A live value on the stage. When it is a number (with or without a unit) and
 * it changes, it counts from the old value to the new one instead of jumping,
 * so the eye sees which way it went. Anything else is shown as it is.
 */
function MetricValue({ value }: { value: string }) {
  const [shown, setShown] = useState(value);
  const previous = useRef(value);
  useEffect(() => {
    const from = NUMBER.exec(previous.current);
    const to = NUMBER.exec(value);
    previous.current = value;
    const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!from || !to || from[2] !== to[2] || from[1] === to[1] || reduced) {
      setShown(value);
      return;
    }
    const a = Number(from[1]);
    const b = Number(to[1]);
    const decimals = (to[1] as string).split('.')[1]?.length ?? 0;
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 460);
      const eased = 1 - (1 - t) ** 3;
      setShown(`${(a + (b - a) * eased).toFixed(decimals)}${to[2]}`);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <>{shown}</>;
}

export interface StageProps {
  scene: Scene;
  metrics?: Metric[];
  /** Slot rendered under the picture, inside the stage frame (a caption, for example). */
  footer?: ReactNode;
  /** Let a diagram's camera follow the action, framing only the part in play. For a stage with a fixed size. */
  camera?: boolean;
  /** With `camera`: frame the whole picture instead of following the action. */
  whole?: boolean;
  /** Ids of the nodes (and `from->to` keys of the wires) of a diagram to draw; the rest are left out. Omit to draw everything. */
  reveal?: readonly string[];
}

/** The framed canvas every visualization is drawn on, with its row of live values. */
export function Stage({ scene, metrics, footer, camera, whole, reveal }: StageProps) {
  return (
    <div className="nxv-stage">
      {metrics && metrics.length > 0 && (
        <div className="nxv-hud" aria-live="polite">
          {metrics.map((m) => (
            <div key={m.label} className={`nxv-chip nxv-tone-${m.tone ?? 'neutral'}`}>
              {/* Keyed by value: a changed number re-mounts the ring, which flashes once. */}
              <span key={`f${m.value}`} className="nxv-chip-flash" aria-hidden="true" />
              <span className="nxv-chip-label">{m.label}</span>
              <span className="nxv-chip-value">
                <MetricValue value={m.value} />
              </span>
            </div>
          ))}
        </div>
      )}
      <div className="nxv-canvas">
        <SceneView scene={scene} camera={camera} whole={whole} reveal={reveal} />
      </div>
      {footer}
    </div>
  );
}
