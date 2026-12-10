/**
 * Lets a touch drag a list row sideways to act on it: right and left each take an optional action. It writes the
 * offset straight to the element, so a drag never re-renders the list. Mouse and pen input is ignored, since those
 * users have the row's buttons, and so are drags that start in the screen edge's back-gesture strip.
 */
import { useCallback, useRef, type MouseEvent, type PointerEvent } from "react";
import { isSwipe, SWIPE_ACT_PX, SWIPE_EDGE_PX, swipeOffset } from "@/lib/now/swipe";

type Drag = { id: number; x: number; y: number; dx: number; on: boolean };

/**
 * Returns the handlers for the row element. The row reads --swipe-x for its offset, and data-swipe (left or right)
 * and data-armed for the hint behind it.
 */
export function useSwipeRow({ onLeft, onRight }: { onLeft?: () => void; onRight?: () => void }) {
  const drag = useRef<Drag | null>(null);
  const swiped = useRef(false);

  const onPointerDown = useCallback((e: PointerEvent<HTMLElement>) => {
    swiped.current = false;
    if (e.pointerType !== "touch" || !e.isPrimary) return;
    if ((e.target as HTMLElement).closest("textarea, input")) return;
    if (e.clientX < SWIPE_EDGE_PX || e.clientX > window.innerWidth - SWIPE_EDGE_PX) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, on: false };
  }, []);

  const onPointerMove = useCallback(
    (e: PointerEvent<HTMLElement>) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      const el = e.currentTarget;
      d.dx = e.clientX - d.x;
      if (!d.on) {
        if (!isSwipe(d.dx, e.clientY - d.y)) return;
        d.on = true;
        swiped.current = true;
        el.setPointerCapture(e.pointerId);
      }
      const act = d.dx < 0 ? onLeft : onRight;
      el.dataset.swipe = d.dx < 0 ? "left" : "right";
      el.dataset.armed = String(Boolean(act) && Math.abs(d.dx) >= SWIPE_ACT_PX);
      el.style.setProperty("--swipe-x", `${swipeOffset(d.dx, Boolean(act))}px`);
    },
    [onLeft, onRight],
  );

  const end = useCallback((e: PointerEvent<HTMLElement>): Drag | null => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return null;
    drag.current = null;
    const el = e.currentTarget;
    delete el.dataset.swipe;
    delete el.dataset.armed;
    el.style.removeProperty("--swipe-x");
    return d;
  }, []);

  const onPointerUp = useCallback(
    (e: PointerEvent<HTMLElement>) => {
      const d = end(e);
      if (!d?.on) return;
      const dx = e.clientX - d.x;
      if (Math.abs(dx) >= SWIPE_ACT_PX) (dx < 0 ? onLeft : onRight)?.();
    },
    [end, onLeft, onRight],
  );

  // The tap that ends a swipe must not also open the row. Keyboard clicks carry no detail and always pass.
  const onClickCapture = useCallback((e: MouseEvent<HTMLElement>) => {
    if (!swiped.current || e.detail === 0) return;
    swiped.current = false;
    e.preventDefault();
    e.stopPropagation();
  }, []);

  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: end, onClickCapture };
}
