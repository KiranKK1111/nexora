'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export const HEADER_SLOT_ID = 'header-slot';
export const HEADER_SLOT_END_ID = 'header-slot-end';

/**
 * Lets a screen put controls of its own in the app header without the header
 * knowing about them. `end` sits just before the theme button, where the search
 * box is on other screens: the lab puts its way back to a lesson, its VS Code
 * windows and its mode switch there. `center` is the middle of the bar; nothing
 * uses it at present. A screen keeps its own copy of the controls for phones,
 * where the header has no room.
 */
export function HeaderSlot({ children, place = 'center' }: { children: ReactNode; place?: 'center' | 'end' }) {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  useEffect(() => setTarget(document.getElementById(place === 'end' ? HEADER_SLOT_END_ID : HEADER_SLOT_ID)), [place]);
  return target ? createPortal(children, target) : null;
}
