// Solver tests (#22, SPEC → Testing → Solver).
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { keyNum, stateKey } from '../../src/engine/keys';
import { apply, isExitLegal, legalMoves, tryMove } from '../../src/engine/moves';
import {
  analyse,
  cachedAnalysis,
  explore,
  hintMove,
  nodeOf,
  optimalFrom,
  pathFrom,
  solve,
  stateOf,
  trapScore,
} from '../../src/engine/solver';
import type { CompiledLevel } from '../../src/engine/compile';
import { DIRS, type BoardState, type Move } from '../../src/engine/types';
import { levelArb } from '../helpers/arbitrary';
import { board, custom } from '../helpers/board';
import { worstCase } from '../helpers/worst';

const ids = (path: readonly Move[]) =>
  path.map((m) => (m.kind === 'exit' ? 'EXIT' : `${String(m.cell)}${m.dir}`));

/** Replays `path` with collision checks; returns the move count at the win, or throws. */
function replay(cl: CompiledLevel, start: BoardState, path: readonly Move[]): number {
  let s = start;
  for (const [i, m] of path.entries()) {
    const r = tryMove(cl, s, m);
    if (!r.ok) throw new Error(`move ${String(i)} (${ids([m]).join('')}) is illegal`);
    if (r.won) {
      if (i !== path.length - 1) throw new Error('won before the end of the path');
      return i + 1;
    }
    s = r.next;
  }
  throw new Error('path never wins');
}

describe('solve: hand-counted boards', () => {
  it('boat one cell below the gate cell: slide north, then exit (2)', () => {
    const b = board({ 4: 'sloop' }, { empty: 1, gate: 'N1' });
    const s = solve(b.cl, b.state);
    expect(s?.optimal).toBe(2);
    expect(ids(s?.path ?? [])).toEqual(['4N', 'EXIT']);
  });

  it('boat two cells below the gate: the empty cell has to loop round the boat (7)', () => {
    // 7N puts the boat in 4 and the gap in 7. The gap needs 4 moves to reach 1 around the
    // boat (7→6→3→0→1 or the mirror), then 4N and the exit: 1 + 4 + 1 + 1 = 7.
    const b = board({ 7: 'sloop' }, { empty: 4, gate: 'N1' });
    const s = solve(b.cl, b.state);
    expect(s?.optimal).toBe(7);
    expect(replay(b.cl, b.state, s?.path ?? [])).toBe(7);
  });

  it('exit blocked by a high overhang in the margin: move the blocker away first (2)', () => {
    // The boom's east end passes (3, −1) at k = 2, where cell 1's branch reaches into the
    // margin. Sliding that tile east clears it; it can't go south, its branch would sweep
    // the boom. The exit fails at the start, so 2 is optimal.
    const b = board({ 0: 'sloop', 1: custom('0,-1,2') }, { empty: 2, gate: 'N0' });
    expect(isExitLegal(b.cl, b.state)).toBe(false);
    const s = solve(b.cl, b.state);
    expect(ids(s?.path ?? [])).toEqual(['1E', 'EXIT']);
  });

  it('exit blocked by a low overhang: a log end catches the bow on a sideways exit (7)', () => {
    // The boat (bow north) leaves east from cell 5; at k = 1 its bow (7, 3) meets the log end
    // that cell 2 pokes south to (8, 3). The log can only leave west along row 3, which the
    // bow also blocks, so the boat steps aside: 5S, 4E, 1S, 2W (log out), 5N, 8N, exit.
    // Lower bound: boat out and back (2) + log (1) + exit (1), plus moving the gap from 4 to
    // 1 and back to 2 (3): 7.
    const b = board({ 5: 'sloop', 2: custom('2,3,1') }, { empty: 8, gate: 'E1' });
    expect(isExitLegal(b.cl, b.state)).toBe(false);
    const s = solve(b.cl, b.state);
    expect(s?.optimal).toBe(7);
    expect(ids(s?.path ?? [])).toEqual(['5S', '4E', '1S', '2W', '5N', '8N', 'EXIT']);
  });

  it('a board where nothing can move is unsolvable (null)', () => {
    // Cell 1 can't slide west (its branch hits cell 3's at (0, 2)); cell 3 can't slide north
    // (its pine hits cell 1's branch at (2, 2)). The boat is far from the gate cell 0.
    const b = board(
      { 8: 'sloop', 1: custom('-1,2,2'), 3: custom('0,-1,2 2,0,2') },
      { empty: 0, gate: 'N0' },
    );
    expect(legalMoves(b.cl, b.state)).toEqual([]);
    expect(solve(b.cl, b.state)).toBeNull();
    const an = analyse(b.cl, b.state);
    expect(an.size).toBe(1);
    expect(an.goals).toBe(0);
    expect(an.maxDist).toBe(-1);
    expect(hintMove(an, b.state)).toBeNull();
  });

  it('an exit that is legal at the start solves in 1', () => {
    const b = board({ 1: 'sloop' }, { empty: 4, gate: 'N1' });
    expect(solve(b.cl, b.state)).toEqual({ optimal: 1, path: [{ kind: 'exit' }] });
  });
});

describe('interchangeable pieces', () => {
  it('two identical tiles swapped give the same keys, node and optimal', () => {
    const b = board({ 7: 'sloop', 0: 'pine-corner', 2: 'rock-pair' }, { empty: 4, gate: 'N1' });
    const swapped = b.state.slice();
    // open water in cells 3 and 5 are interchangeable
    [swapped[3], swapped[5]] = [b.state[5] ?? -1, b.state[3] ?? -1];
    expect(stateKey(b.cl, swapped)).toBe(stateKey(b.cl, b.state));
    expect(keyNum(b.cl, swapped)).toBe(keyNum(b.cl, b.state));
    const an = analyse(b.cl, b.state);
    expect(nodeOf(an, swapped)).toBe(0);
    expect(solve(b.cl, swapped)?.optimal).toBe(solve(b.cl, b.state)?.optimal);
  });
});

describe('worst case (9!/2 states)', () => {
  it('maps the full 181,440-state component', () => {
    const cl = worstCase();
    const t = performance.now();
    const an = analyse(cl);
    const ms = performance.now() - t;
    expect(an.size).toBe(181_440);
    expect(an.goals).toBeGreaterThan(0);
    // The real target (< 300 ms in plain Node) is checked by `npm run perf`; this only
    // catches a gross regression under Vitest's slower module runner.
    expect(ms).toBeLessThan(2000);
  });
});

describe('solver properties (random layouts)', () => {
  it('the explored graph matches legalMoves and isExitLegal on every expanded node', () => {
    fc.assert(
      fc.property(levelArb, ({ cl }) => {
        const g = explore(cl, cl.start, true);
        const expanded = g.firstGoal >= 0 ? g.firstGoal : g.size;
        for (let v = 0; v < Math.min(expanded, 200); v++) {
          const s = stateOf(g, v);
          const legal = legalMoves(cl, s).filter(
            (m): m is Extract<Move, { kind: 'slide' }> => m.kind === 'slide',
          );
          const fromGraph = DIRS.flatMap((d, di) => ((g.adj[v * 4 + di] ?? -1) >= 0 ? [d] : []));
          expect(fromGraph.sort()).toEqual(legal.map((m) => m.dir).sort());
          expect(g.goal[v] === 1).toBe(isExitLegal(cl, s));
          for (let di = 0; di < 4; di++) {
            const w = g.adj[v * 4 + di] ?? -1;
            if (w < 0) continue;
            const m = legal.find((x) => x.dir === DIRS[di]);
            if (!m) throw new Error('missing move');
            expect(g.keys[w]).toBe(keyNum(cl, apply(cl, s, m)));
          }
        }
      }),
      { numRuns: 300, seed: 7 },
    );
  });

  it('solve, analyse and hints agree, and every path replays to a win in `optimal` moves', () => {
    fc.assert(
      fc.property(levelArb, ({ cl }) => {
        const s = solve(cl);
        const an = analyse(cl);
        expect(optimalFrom(an, cl.start)).toBe(s?.optimal ?? null);
        if (!s) return;
        expect(replay(cl, cl.start, s.path)).toBe(s.optimal);
        expect(replay(cl, cl.start, pathFrom(an, 0) ?? [])).toBe(s.optimal);
        // Following hints from the start wins in exactly `optimal` moves.
        let state = cl.start;
        for (let i = 0; i < s.optimal; i++) {
          const m = hintMove(an, state);
          if (!m) throw new Error('no hint');
          const r = tryMove(cl, state, m);
          if (!r.ok) throw new Error('hint is illegal');
          if (r.won) {
            expect(i + 1).toBe(s.optimal);
            break;
          }
          state = r.next;
        }
        // Solving from the farthest state gives maxDist + 1.
        const far = an.farthest[0];
        if (far !== undefined) {
          expect(solve(cl, stateOf(an.graph, far))?.optimal).toBe(an.maxDist + 1);
          const t = trapScore(an, far);
          expect(t).toBeGreaterThanOrEqual(0);
          expect(t).toBeLessThanOrEqual(1);
        }
      }),
      { numRuns: 60, seed: 11 },
    );
    // ~4 s on a 4-core machine running test files in parallel, too close to the 5 s default.
    // Speed is gated by `npm run perf`; this test is about correctness.
  }, 30_000);

  it('cachedAnalysis memoises per level', () => {
    const cl = board({ 4: 'sloop' }, { empty: 1 }).cl;
    expect(cachedAnalysis(cl)).toBe(cachedAnalysis(cl));
  });
});
