/**
 * Geometry of the swipe on a Now row. Pure functions only, so the hook and the tests share one source of truth.
 */

/** How far a row travels before letting go acts on it. */
export const SWIPE_ACT_PX = 88;

/** The screen-edge strip left to the system back and forward gestures. */
export const SWIPE_EDGE_PX = 24;

/**
 * Damps a pull past the limit: travel slows the further the finger goes and never gains more than `give` px.
 */
export function rubberBand(over: number, give = 40): number {
  return (give * over) / (over + give * 2);
}

/**
 * Returns the row's offset for a finger travel of dx. The row follows the finger up to the act point and resists past
 * it; a direction with no action resists from the start.
 */
export function swipeOffset(dx: number, hasAction: boolean): number {
  const free = hasAction ? SWIPE_ACT_PX : 0;
  const dist = Math.abs(dx);
  return Math.sign(dx) * (dist <= free ? dist : free + rubberBand(dist - free));
}

/**
 * Reports whether a first movement is a swipe: far enough, and clearly more sideways than a scroll.
 */
export function isSwipe(dx: number, dy: number): boolean {
  return Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.5;
}
