// Stars (SPEC → Winning; #1 item 9 keeps the best result per level elsewhere).

/**
 * 3 if moves ≤ optimal, 2 if moves ≤ ⌈1.5 × optimal⌉, otherwise 1.
 * A level solved with a hint earns at most 2.
 */
export function stars(moves: number, optimal: number, hinted: boolean): 1 | 2 | 3 {
  let s: 1 | 2 | 3 = 1;
  if (moves <= optimal) s = 3;
  else if (moves <= Math.ceil(optimal * 1.5)) s = 2;
  return hinted && s === 3 ? 2 : s;
}
