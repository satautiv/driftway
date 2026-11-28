// Pointer gesture classification (SPEC → Input), as pure functions for unit tests.
import type { Dir } from '../game/types';

/** A drag becomes a swipe once it passes this many CSS pixels. */
export const SWIPE_PX = 12;
/** A tap is shorter than this and never passed SWIPE_PX. */
export const TAP_MS = 300;

export type Gesture = 'pending' | 'swipe' | 'tap' | 'none';

/** While the pointer is down: has the drag become a swipe yet? */
export function isSwipe(dx: number, dy: number, threshold = SWIPE_PX): boolean {
  return Math.hypot(dx, dy) >= threshold;
}

/** On release of a drag that never became a swipe. */
export function isTap(dx: number, dy: number, ms: number): boolean {
  return !isSwipe(dx, dy) && ms < TAP_MS;
}

/** The dominant screen axis of a drag (screen y grows downward). */
export function dominantAxisDir(dx: number, dy: number): Dir {
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'E' : 'W';
  return dy >= 0 ? 'S' : 'N';
}

/**
 * The board direction a swipe means, given where each board direction points on screen at
 * the touched tile (the camera is yawed, so board axes are not screen axes). Picks the board
 * direction whose screen vector best matches the swipe. With unrotated axes this is
 * exactly the dominant axis.
 */
export function swipeDir(
  dx: number,
  dy: number,
  screenDirs: Readonly<Record<Dir, { x: number; y: number }>>,
): Dir {
  const len = Math.hypot(dx, dy) || 1;
  let best: Dir = 'N';
  let bestDot = -Infinity;
  for (const d of ['N', 'E', 'S', 'W'] as const) {
    const v = screenDirs[d];
    const vl = Math.hypot(v.x, v.y) || 1;
    const dot = (dx * v.x + dy * v.y) / (len * vl);
    if (dot > bestDot) {
      bestDot = dot;
      best = d;
    }
  }
  return best;
}
