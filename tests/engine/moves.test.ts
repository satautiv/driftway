import { describe, expect, it } from 'vitest';
import {
  apply,
  candidateMoves,
  isExitLegal,
  legalMoves,
  moveFromCellDir,
  reverseMove,
  tryMove,
} from '../../src/engine/moves';
import { stars } from '../../src/engine/score';
import type { Move } from '../../src/engine/types';
import { board, custom } from '../helpers/board';

const slides = (ms: Move[]) =>
  ms
    .filter((m) => m.kind === 'slide')
    .map((m) => `${String(m.cell)}${m.dir}`)
    .sort();

describe('candidateMoves', () => {
  it('corner empty cell → 2 candidates', () => {
    const b = board({ 4: 'sloop' }, { empty: 0 });
    expect(slides(candidateMoves(b.cl, b.state))).toEqual(['1W', '3N']);
  });

  it('edge empty cell → 3 candidates', () => {
    const b = board({ 4: 'sloop' }, { empty: 1, gate: 'S1' });
    expect(slides(candidateMoves(b.cl, b.state))).toEqual(['0E', '2W', '4N']);
  });

  it('centre empty cell → 4 candidates', () => {
    const b = board({ 0: 'sloop' }, { empty: 4, gate: 'S2' });
    expect(slides(candidateMoves(b.cl, b.state))).toEqual(['1S', '3E', '5W', '7N']);
    expect(candidateMoves(b.cl, b.state).some((m) => m.kind === 'exit')).toBe(false);
  });

  it('adds the exit when the boat sits in the gate cell', () => {
    const b = board({ 1: 'sloop' }, { empty: 4, gate: 'N1' });
    expect(candidateMoves(b.cl, b.state)).toContainEqual({ kind: 'exit' });
    expect(candidateMoves(b.cl, b.state)).toHaveLength(5);
  });
});

describe('legalMoves', () => {
  it('always runs canSlide on each candidate', () => {
    // Pine next to the boom at cell 3 (2,0): the boat can't go north.
    const b = board({ 4: 'sloop', 3: 'pine-corner' }, { empty: 1 });
    expect(slides(legalMoves(b.cl, b.state))).toEqual(['0E', '2W']);
    const open = board({ 4: 'sloop' }, { empty: 1 });
    expect(slides(legalMoves(open.cl, open.state))).toEqual(['0E', '2W', '4N']);
  });
});

describe('exit', () => {
  it('is legal through an open gate, counts as a move and wins', () => {
    const b = board({ 1: 'sloop' }, { empty: 4, gate: 'N1' });
    expect(isExitLegal(b.cl, b.state)).toBe(true);
    expect(legalMoves(b.cl, b.state)).toContainEqual({ kind: 'exit' });
    const r = tryMove(b.cl, b.state, { kind: 'exit' });
    expect(r).toEqual({ ok: true, next: b.state, won: true });
  });

  it("is blocked by a neighbour's overhang in the margin outside the gate", () => {
    // Cell 0 leans a canopy north into the margin at (2, −1): the boom's west end hits it.
    const b = board({ 1: 'sloop', 0: custom('2,0,1 2,-1,2') }, { empty: 4, gate: 'N1' });
    expect(isExitLegal(b.cl, b.state)).toBe(false);
    expect(legalMoves(b.cl, b.state)).not.toContainEqual({ kind: 'exit' });
    expect(tryMove(b.cl, b.state, { kind: 'exit' })).toEqual({
      ok: false,
      collision: { ok: false, k: 2, voxel: { x: 2, y: -1, layer: 2 }, otherPiece: b.at(0) },
    });
    // A low overhang there passes under the boom (and misses the hull at x = 4).
    const low = board({ 1: 'sloop', 0: custom('2,0,1 2,-1,1') }, { empty: 4, gate: 'N1' });
    expect(isExitLegal(low.cl, low.state)).toBe(true);
  });

  it('works sideways: the boat can leave through an E gate', () => {
    // Boat in cell 5 (bow north) exits east; its boom already reaches x = 9 in the margin.
    const b = board({ 5: 'sloop' }, { empty: 0, gate: 'E1' });
    expect(isExitLegal(b.cl, b.state)).toBe(true);
    const high = board({ 5: 'sloop', 8: custom('2,0,1 3,-1,2') }, { empty: 0, gate: 'E1' });
    // A canopy at (9, 5) in the margin misses the boom (y = 4) and is above the hull.
    expect(isExitLegal(high.cl, high.state)).toBe(true);
    const hull = board({ 5: 'sloop', 8: custom('2,0,1 3,-1,1') }, { empty: 0, gate: 'E1' });
    // A low overhang at (9, 5) is hit by the stern (7, 5) at k = 2.
    expect(isExitLegal(hull.cl, hull.state)).toBe(false);
  });

  it('is not legal when the boat is elsewhere', () => {
    const b = board({ 4: 'sloop' }, { empty: 1, gate: 'N1' });
    expect(isExitLegal(b.cl, b.state)).toBe(false);
    expect(tryMove(b.cl, b.state, { kind: 'exit' })).toEqual({ ok: false, collision: null });
  });
});

describe('apply', () => {
  it('returns a new state and never mutates the input', () => {
    const b = board({ 4: 'sloop' }, { empty: 1 });
    const before = Array.from(b.state);
    const startBefore = Array.from(b.cl.start);
    const next = apply(b.cl, b.state, { kind: 'slide', cell: 4, dir: 'N' });
    expect(Array.from(b.state)).toEqual(before);
    expect(Array.from(b.cl.start)).toEqual(startBefore);
    expect(next).not.toBe(b.state);
    expect(next[1]).toBe(b.at(4));
    expect(next[4]).toBe(-1);
    const exit = apply(b.cl, next, { kind: 'exit' });
    expect(exit).not.toBe(next);
    expect(exit).toEqual(next);
  });

  it('throws on a move that is not a candidate', () => {
    const b = board({ 4: 'sloop' }, { empty: 1 });
    expect(() => apply(b.cl, b.state, { kind: 'slide', cell: 4, dir: 'S' })).toThrow(RangeError);
    expect(() => apply(b.cl, b.state, { kind: 'slide', cell: 2, dir: 'E' })).toThrow(RangeError);
  });

  it('reverseMove undoes a slide', () => {
    const b = board({ 4: 'sloop' }, { empty: 1 });
    const m = { kind: 'slide', cell: 4, dir: 'N' } as const;
    const next = apply(b.cl, b.state, m);
    expect(reverseMove(m)).toEqual({ kind: 'slide', cell: 1, dir: 'S' });
    expect(apply(b.cl, next, reverseMove(m))).toEqual(b.state);
  });
});

describe('tryMove and moveFromCellDir', () => {
  it('tryMove returns the next state or the collision', () => {
    const b = board({ 4: 'sloop', 3: 'pine-corner' }, { empty: 1 });
    const ok = tryMove(b.cl, b.state, { kind: 'slide', cell: 0, dir: 'E' });
    expect(ok.ok && ok.next[0]).toBe(-1);
    expect(ok.ok && ok.won).toBe(false);
    expect(tryMove(b.cl, b.state, { kind: 'slide', cell: 4, dir: 'N' })).toEqual({
      ok: false,
      collision: { ok: false, k: 1, voxel: { x: 2, y: 3, layer: 2 }, otherPiece: b.at(3) },
    });
    expect(tryMove(b.cl, b.state, { kind: 'slide', cell: 8, dir: 'N' })).toEqual({
      ok: false,
      collision: null,
    });
  });

  it('maps UI intents, including the exit', () => {
    const b = board({ 1: 'sloop' }, { empty: 4, gate: 'N1' });
    expect(moveFromCellDir(b.cl, b.state, 1, 'N')).toEqual({ kind: 'exit' });
    expect(moveFromCellDir(b.cl, b.state, 1, 'S')).toEqual({ kind: 'slide', cell: 1, dir: 'S' });
    expect(moveFromCellDir(b.cl, b.state, 3, 'E')).toEqual({ kind: 'slide', cell: 3, dir: 'E' });
    expect(moveFromCellDir(b.cl, b.state, 3, 'N')).toBeNull();
    expect(moveFromCellDir(b.cl, b.state, 0, 'N')).toBeNull(); // off the board, not the boat
    expect(moveFromCellDir(b.cl, b.state, 4, 'N')).toBeNull(); // the empty cell itself
  });
});

describe('stars', () => {
  it('optimal = 7 → 3★ at 7, 2★ at 11, 1★ at 12', () => {
    expect(stars(5, 7, false)).toBe(3);
    expect(stars(7, 7, false)).toBe(3);
    expect(stars(8, 7, false)).toBe(2);
    expect(stars(11, 7, false)).toBe(2); // ⌈10.5⌉ = 11
    expect(stars(12, 7, false)).toBe(1);
  });

  it('a hint caps the result at 2★', () => {
    expect(stars(7, 7, true)).toBe(2);
    expect(stars(11, 7, true)).toBe(2);
    expect(stars(12, 7, true)).toBe(1);
  });

  it('rounds the 2★ bound up only when needed', () => {
    expect(stars(15, 10, false)).toBe(2);
    expect(stars(16, 10, false)).toBe(1);
  });
});
