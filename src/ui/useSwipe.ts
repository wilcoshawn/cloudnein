import { useEffect, useRef, useState } from 'react';

/** How far (px) a row must travel before letting go acts on it. */
export const SWIPE_AT = 90;

/**
 * Horizontal swipes on a row: a finger or pen on touch screens, or a
 * two-finger trackpad swipe on a Mac. The mouse is left alone, since a mouse
 * drag moves the task instead.
 */
export function useSwipe(enabled: boolean, onRight: () => void, onLeft: () => void) {
  const [dx, setDx] = useState(0);
  const [settling, setSettling] = useState(false);
  const start = useRef<{ x: number; y: number; id: number; swiping: boolean } | null>(null);
  const wheel = useRef({ total: 0, timer: 0, quietUntil: 0 });
  const handlers = useRef({ onRight, onLeft });
  handlers.current = { onRight, onLeft };

  const finish = (dist: number) => {
    setSettling(true);
    if (dist >= SWIPE_AT) handlers.current.onRight();
    else if (dist <= -SWIPE_AT) handlers.current.onLeft();
    setDx(0);
    window.setTimeout(() => setSettling(false), 260);
  };

  useEffect(() => () => window.clearTimeout(wheel.current.timer), []);

  const limit = (v: number) => Math.max(-160, Math.min(160, v));

  return {
    dx,
    settling,
    bind: enabled ? {
      onPointerDown(e: React.PointerEvent) {
        if (e.pointerType === 'mouse') return;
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
      onWheel(e: React.WheelEvent) {
        const w = wheel.current;
        if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || Date.now() < w.quietUntil) return;
        // Trackpad: two fingers to the right report negative deltaX.
        w.total = limit(w.total - e.deltaX);
        setDx(w.total);
        window.clearTimeout(w.timer);
        w.timer = window.setTimeout(() => {
          const dist = w.total;
          w.total = 0;
          // Ignore the trackpad's leftover momentum after the swipe ends.
          w.quietUntil = Date.now() + 450;
          finish(dist);
        }, 120);
      },
    } : {},
  };
}
