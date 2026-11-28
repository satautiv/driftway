// Property tests the generator and solver rely on (#21, SPEC → Testing).
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { canSlide } from '../../src/engine/collision';
import type { CompiledLevel } from '../../src/engine/compile';
import { keyNum, stateKey } from '../../src/engine/keys';
import {
  apply,
  candidateMoves,
  isExitLegal,
  legalMoves,
  neighbour,
  reverseMove,
} from '../../src/engine/moves';
import { cellOf, cellX, cellY } from '../../src/engine/occupancy';
import { isOverhang } from '../../src/engine/rotate';
import { DIR_VEC, type BoardState, type Dir, type Move } from '../../src/engine/types';
import { hasStaticCollision, walkArb } from '../helpers/arbitrary';

const RUNS = 10_000;
const STEPS = 12;

/** The piece that `move` would move, its cell and the slide direction. */
function mover(
  cl: CompiledLevel,
  state: BoardState,
  m: Move,
): { piece: number; cell: number; dir: Dir } {
  if (m.kind === 'exit') return { piece: cl.boat, cell: cl.gateCell, dir: cl.gateDir };
  return { piece: state[m.cell] ?? -1, cell: m.cell, dir: m.dir };
}

const moveId = (m: Move) => (m.kind === 'exit' ? 'exit' : `${String(m.cell)}${m.dir}`);
const ids = (ms: Move[]) => ms.map(moveId).sort().join(' ');
const sameState = (a: BoardState, b: BoardState) => a.every((v, i) => v === b[i]);

describe('engine properties (random layouts, random walks)', () => {
  it(`reversibility: every legal slide's reverse is legal and restores the state (${String(RUNS)} runs)`, () => {
    fc.assert(
      fc.property(walkArb(STEPS), ({ cl, states }) => {
        for (const s of states) {
          for (const m of legalMoves(cl, s)) {
            if (m.kind !== 'slide') continue;
            const next = apply(cl, s, m);
            const back = reverseMove(m);
            if (!legalMoves(cl, next).some((n) => moveId(n) === moveId(back))) return false;
            if (!sameState(apply(cl, next, back), s)) return false;
          }
        }
        return true;
      }),
      { numRuns: RUNS },
    );
  });

  it('what can collide: same layer, at least one overhang, never a centre spot', () => {
    let collisions = 0;
    let lowCollisions = 0;
    fc.assert(
      fc.property(walkArb(STEPS), ({ cl, states }) => {
        for (const s of states) {
          for (const m of candidateMoves(cl, s)) {
            const { piece, cell, dir } = mover(cl, s, m);
            const r = canSlide(cl, s, piece, dir, { full: true });
            if (r.ok) continue;
            collisions++;
            const { x, y, layer } = r.voxel;
            if (layer === 1) lowCollisions++;
            // Recompute the moving voxel that produced the hit.
            const { dx: sx, dy: sy } = DIR_VEC[dir];
            const mdx = x - r.k * sx - cellX(cell);
            const mdy = y - r.k * sy - cellY(cell);
            const mv = cl.pieces[piece]?.voxels.find(
              (v) => v.dx === mdx && v.dy === mdy && v.layer === layer,
            );
            expect(mv, 'moving voxel on the hit layer').toBeDefined();
            // The voxel it hit, on the same layer, in the other piece's own frame.
            const oc = cellOf(s, r.otherPiece);
            const odx = x - cellX(oc);
            const ody = y - cellY(oc);
            const ov = cl.pieces[r.otherPiece]?.voxels.find(
              (v) => v.dx === odx && v.dy === ody && v.layer === layer,
            );
            expect(ov, 'hit voxel on the same layer').toBeDefined();
            expect(r.otherPiece).not.toBe(piece);
            expect(isOverhang(mdx, mdy) || isOverhang(odx, ody), 'one of them is an overhang').toBe(
              true,
            );
            const onBoard = x >= 0 && x <= 8 && y >= 0 && y <= 8;
            expect(onBoard && x % 3 === 1 && y % 3 === 1, 'never a centre spot').toBe(false);
          }
        }
      }),
      { numRuns: RUNS },
    );
    // Sanity: the generator really exercises collisions, on layer 1 too.
    expect(collisions).toBeGreaterThan(1000);
    expect(lowCollisions).toBeGreaterThan(50);
  });

  // Only real candidates (into the empty cell, or the exit): the skipped voxels can't collide
  // there. A slide into an occupied cell could hit them, but no move ever does that.
  it('fast path == full check on every candidate', () => {
    fc.assert(
      fc.property(walkArb(STEPS), ({ cl, states }) => {
        for (const s of states) {
          for (const m of candidateMoves(cl, s)) {
            const { piece, dir } = mover(cl, s, m);
            const fast = canSlide(cl, s, piece, dir);
            const full = canSlide(cl, s, piece, dir, { full: true });
            if (JSON.stringify(fast) !== JSON.stringify(full)) return false;
          }
        }
        return true;
      }),
      { numRuns: RUNS },
    );
  });

  it('classes are sound: swapping two same-class pieces changes no move and no key', () => {
    let swaps = 0;
    fc.assert(
      fc.property(walkArb(STEPS), ({ cl, states }) => {
        for (const s of states) {
          const before = ids(legalMoves(cl, s));
          const exit = isExitLegal(cl, s);
          for (let a = 0; a < 9; a++) {
            for (let b = a + 1; b < 9; b++) {
              const pa = s[a] ?? -1;
              const pb = s[b] ?? -1;
              if (pa < 0 || pb < 0) continue;
              if (cl.pieces[pa]?.classId !== cl.pieces[pb]?.classId) continue;
              swaps++;
              const t = s.slice();
              t[a] = pb;
              t[b] = pa;
              if (ids(legalMoves(cl, t)) !== before || isExitLegal(cl, t) !== exit) return false;
              if (stateKey(cl, t) !== stateKey(cl, s) || keyNum(cl, t) !== keyNum(cl, s)) {
                return false;
              }
            }
          }
        }
        return true;
      }),
      { numRuns: RUNS },
    );
    expect(swaps).toBeGreaterThan(1000);
  });

  it('no static collisions: apply never produces a colliding state', () => {
    fc.assert(
      fc.property(walkArb(STEPS), ({ cl, states }) => {
        for (const s of states) {
          if (hasStaticCollision(cl, s)) return false;
          // Every legal move from here, too.
          for (const m of legalMoves(cl, s))
            if (hasStaticCollision(cl, apply(cl, s, m))) return false;
        }
        return true;
      }),
      { numRuns: RUNS },
    );
  });

  it('walks stay well-formed: one empty cell, each piece exactly once', () => {
    fc.assert(
      fc.property(walkArb(STEPS), ({ states }) => {
        for (const s of states) {
          expect(Array.from(s).sort()).toEqual([-1, 0, 1, 2, 3, 4, 5, 6, 7]);
        }
      }),
      { numRuns: 1000 },
    );
    expect(neighbour(4, 'N')).toBe(1);
  });
});
