import { useEffect, useRef, useState } from 'react';

/** How far (px) a swipe right must travel to tick. */
export const SWIPE_AT = 90;
/** A swipe left must cross this share of the row to delete: nearly all the way. */
export const DELETE_AT = 0.85;

/**
 * Horizontal swipes on a row: a finger or pen on touch screens, or a
 * two-finger trackpad swipe on a Mac. The mouse is left alone, since a mouse
 * drag moves the task instead.
 */
export function useSwipe(enabled: boolean, onRight: () => void, onLeft: () => void) {
  const [dx, setDx] = useState(0);
  /** Set while a deleted row slides away and closes up. */
  const [removing, setRemoving] = useState(false);
  const width = useRef(400);
  const [settling, setSettling] = useState(false);
  const start = useRef<{ x: number; y: number; id: number; swiping: boolean } | null>(null);
  const wheel = useRef({ total: 0, timer: 0, quietUntil: 0 });
  const handlers = useRef({ onRight, onLeft });
  handlers.current = { onRight, onLeft };

  const finish = (dist: number) => {
    setSettling(true);
    if (dist <= -width.current * DELETE_AT) {
      // Slide the rest of the way off, let the list close up, then delete.
      setDx(-width.current);
      setRemoving(true);
      window.setTimeout(() => handlers.current.onLeft(), 520);
      return;
    }
    if (dist >= SWIPE_AT) handlers.current.onRight();
    setDx(0);
    window.setTimeout(() => setSettling(false), 260);
  };

  useEffect(() => () => window.clearTimeout(wheel.current.timer), []);

  const limit = (v: number) => Math.max(-width.current, Math.min(160, v));

  return {
    dx,
    settling,
    removing,
    /** For the row's container, which stays put while the row slides. */
    onWheel: enabled ? (e: React.WheelEvent) => {
        const w = wheel.current;
        if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || Date.now() < w.quietUntil) return;
        width.current = (e.currentTarget as HTMLElement).offsetWidth;
        // Trackpad: two fingers to the right report negative deltaX.
        w.total = limit(w.total - e.deltaX);
        setDx(w.total);
        window.clearTimeout(w.timer);
        w.timer = window.setTimeout(() => {
          const dist = w.total;
          w.total = 0;
          // After a swipe that did something, ignore the trackpad's leftover momentum.
          if (dist >= SWIPE_AT || dist <= -width.current * DELETE_AT) w.quietUntil = Date.now() + 400;
          finish(dist);
        }, 120);
      } : undefined,
    deleteArmed: (d: number) => d <= -width.current * DELETE_AT,
    bind: enabled ? {
      onPointerDown(e: React.PointerEvent) {
        if (e.pointerType === 'mouse') return;
        width.current = (e.currentTarget as HTMLElement).offsetWidth;
        start.current = { x: e.clientX, y: e.clientY, id: e.pointerId, swiping: false };
      },
      onPointerMove(e: React.PointerEvent) {
        const s = start.current;
        if (!s || s.id !== e.pointerId) return;
        const mx = e.clientX - s.x, my = e.clientY - s.y;
        if (!s.swiping) {
          if (Math.abs(my) > 12) { start.current = null; return; } // a scroll, not a swipe
          if (Math.abs(mx) < 10) return;
          s.swiping = true;
          (e.currentTarget as Element).setPointerCapture(e.pointerId);
        }
        setDx(limit(mx));
      },
      onPointerUp(e: React.PointerEvent) {
        const s = start.current;
        start.current = null;
        if (s?.swiping) { e.preventDefault(); finish(limit(e.clientX - s.x)); }
      },
      onPointerCancel() { if (start.current?.swiping) finish(0); start.current = null; },
    } : {},
  };
}
