// State keys (SPEC → Solver): one char per cell = the class of the piece there, '.' = empty.
// Interchangeable pieces share a class, so swapping them never changes the key.
import type { CompiledLevel } from './compile';
import type { BoardState } from './types';

/** The SPEC's 9-character key, e.g. "aB.bcadde". */
export function stateKey(cl: CompiledLevel, state: BoardState): string {
  let s = '';
  for (let c = 0; c < 9; c++) {
    const p = state[c] ?? -1;
    s += p < 0 ? '.' : (cl.classChars[cl.pieces[p]?.classId ?? 0] ?? '?');
  }
  return s;
}

/**
 * Numeric twin of `stateKey` (PLAN §1.3): base-10 digits, cell 0 most significant,
 * digit = classId + 1, empty = 0. At most 9 classes, so always < 10⁹ < 2³².
 */
export function keyNum(cl: CompiledLevel, state: BoardState): number {
  let n = 0;
  for (let c = 0; c < 9; c++) {
    const p = state[c] ?? -1;
    n = n * 10 + (p < 0 ? 0 : (cl.pieces[p]?.classId ?? 0) + 1);
  }
  return n;
}
