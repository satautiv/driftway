// Engine benchmarks (#21). SPEC target: canSlide < 2 µs per call. CI doesn't fail on numbers;
// run `npm run bench` and record the baseline in docs/PLAN.md §3.10.
import fc from 'fast-check';
import { describe, test } from 'vitest';
import { canSlide, slideOnGrid } from '../src/engine/collision';
import { candidateMoves, legalMoves } from '../src/engine/moves';
import { buildOccupancy, GRID_SIZE } from '../src/engine/occupancy';
import type { Move } from '../src/engine/types';
import { walkArb } from './helpers/arbitrary';

// 200 random mid-walk states and their candidate slides, fixed seed for repeatability.
const walks = fc.sample(walkArb(20), { numRuns: 200, seed: 42 });
const cases = walks.flatMap(({ cl, states }) => {
  const s = states[states.length - 1] ?? cl.start;
  const grid = buildOccupancy(cl, s, new Uint8Array(GRID_SIZE));
  return candidateMoves(cl, s).map((m: Move) => {
    const piece = m.kind === 'exit' ? cl.boat : (s[m.cell] ?? 0);
    const cell = m.kind === 'exit' ? cl.gateCell : m.cell;
    const dir = m.kind === 'exit' ? cl.gateDir : m.dir;
    return { cl, s, grid, piece, cell, dir };
  });
});

type Case = (typeof cases)[number];

// Each iteration runs every case once, so timer overhead is spread over many calls.
const variants: [string, (c: Case) => unknown][] = [
  ['canSlide (builds the grid each call)', (c) => canSlide(c.cl, c.s, c.piece, c.dir)],
  [
    'slideOnGrid, fast path, prebuilt grid',
    (c) => slideOnGrid(c.cl, c.grid, c.piece, c.cell, c.dir),
  ],
  [
    'slideOnGrid, full check, prebuilt grid',
    (c) => slideOnGrid(c.cl, c.grid, c.piece, c.cell, c.dir, true),
  ],
  ['legalMoves (per state)', (c) => legalMoves(c.cl, c.s)],
];

describe('canSlide', () => {
  test(`per-call cost over ${String(cases.length)} random candidate slides`, async ({ bench }) => {
    const rows: string[] = [];
    for (const [name, fn] of variants) {
      const r = await bench(name, () => {
        for (const c of cases) fn(c);
      }).run();
      const us = (ms: number) => ((ms * 1000) / cases.length).toFixed(3);
      rows.push(`${name.padEnd(42)} mean ${us(r.latency.mean)} µs  p99 ${us(r.latency.p99)} µs`);
    }
    console.log(`\ncanSlide benchmark (µs per call; SPEC target < 2 µs)\n${rows.join('\n')}`);
  });
});
