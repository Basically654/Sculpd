// lib/calendar/swipe-gesture.ts

export const SWIPE_REVEAL_WIDTH = 72;
export const SWIPE_DRAG_SLOP_PX = 8;
export const FULL_SWIPE_THRESHOLD_RATIO = 0.65;

export type DragAxis = "x" | "y" | null;
export type SwipeOutcome = "delete" | "open" | "closed";

/**
 * Determines whether pointer movement has committed to horizontal drag or vertical scroll.
 * Only locks horizontal drag when |deltaX| strictly exceeds |deltaY| past the slop threshold.
 */
export function resolveDragAxis(
  deltaX: number,
  deltaY: number,
  slopPx: number = SWIPE_DRAG_SLOP_PX
): DragAxis {
  const absX = Math.abs(deltaX);
  const absY = Math.abs(deltaY);
  if (absX < slopPx && absY < slopPx) {
    return null;
  }
  return absX > absY ? "x" : "y";
}

/**
 * Clamps horizontal swipe translation so cards only slide left from resting 0px.
 */
export function clampSwipeOffset(rawOffset: number, containerWidth: number): number {
  const maxLeftOffset = -Math.max(SWIPE_REVEAL_WIDTH, containerWidth * 0.85);
  return Math.max(maxLeftOffset, Math.min(0, rawOffset));
}

/**
 * Resolves final card state on pointer release:
 * - "delete" when swiped left past the full-commit threshold (> 65% of item width)
 * - "open" when swiped partially left past half the reveal width
 * - "closed" when swiped right or below the reveal threshold
 */
export function resolveSwipeOutcome(params: {
  currentOffset: number;
  startOffset: number;
  deltaX: number;
  containerWidth: number;
}): SwipeOutcome {
  const { currentOffset, startOffset, deltaX, containerWidth } = params;
  const absOffset = Math.abs(currentOffset);

  if (containerWidth > 0 && absOffset >= containerWidth * FULL_SWIPE_THRESHOLD_RATIO) {
    return "delete";
  }

  // Easy swipe-right dismissal from an already revealed card
  if (startOffset < 0 && deltaX > 16 && absOffset < SWIPE_REVEAL_WIDTH) {
    return "closed";
  }

  if (absOffset >= SWIPE_REVEAL_WIDTH * 0.5) {
    return "open";
  }

  return "closed";
}
