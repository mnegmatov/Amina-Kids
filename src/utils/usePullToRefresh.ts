import { useEffect, useRef } from 'react';

export function usePullToRefresh(enabled: boolean, onRefresh: () => void) {
  const callback = useRef(onRefresh);
  callback.current = onRefresh;

  useEffect(() => {
    if (!enabled) return;
    let start: { x: number; y: number } | null = null;
    const begin = (event: TouchEvent) => {
      start = null;
      if (event.touches.length !== 1 || window.scrollY > 0 || document.body.style.overflow === 'hidden') return;
      const target = event.target;
      if (target instanceof Element && target.closest('input, textarea, select, [role="dialog"], [contenteditable], [data-no-pull-refresh]')) return;
      const touch = event.touches[0];
      start = { x: touch.clientX, y: touch.clientY };
    };
    const cancel = () => { start = null; };
    const move = (event: TouchEvent) => {
      if (!start) return;
      const touch = event.touches[0];
      if (event.touches.length !== 1 || window.scrollY > 0
        || Math.abs(touch.clientX - start.x) > 40 || touch.clientY - start.y < -15) cancel();
    };
    const end = (event: TouchEvent) => {
      const touch = event.changedTouches[0];
      const shouldRefresh = start && touch && window.scrollY <= 0
        && touch.clientY - start.y >= 85 && Math.abs(touch.clientX - start.x) <= 40;
      cancel();
      if (shouldRefresh) callback.current();
    };
    const passive = { passive: true };
    window.addEventListener('touchstart', begin, passive);
    window.addEventListener('touchmove', move, passive);
    window.addEventListener('touchend', end, passive);
    window.addEventListener('touchcancel', cancel, passive);
    return () => {
      window.removeEventListener('touchstart', begin);
      window.removeEventListener('touchmove', move);
      window.removeEventListener('touchend', end);
      window.removeEventListener('touchcancel', cancel);
    };
  }, [enabled]);
}
