import { describe, expect, it } from 'vitest';
import type { BoardState } from '../../src/engine';
import {
  apply,
  compileLevel,
  legalMoves,
  mulberry32,
  optimalFrom,
  cachedAnalysis,
} from '../../src/engine';
import { hintFor } from '../../src/game/hints';
import { readCatalogue, readPacks } from '../../src/gen/data';

const catalogue = readCatalogue();
const levels = readPacks().flatMap((p) => p.levels);

describe('runtime hints (#36)', () => {
  it('following hints from random mid-level boards exits in exactly the optimal count', () => {
    const rng = mulberry32(36);
    for (const level of levels.filter((_, i) => i % 3 === 0)) {
      const cl = compileLevel(level, catalogue);
      // Wander a random number of legal slides away from the start.
      let state: BoardState = cl.start.slice();
      const steps = Math.floor(rng() * 25);
      for (let i = 0; i < steps; i++) {
        const slides = legalMoves(cl, state).filter((m) => m.kind === 'slide');
        const m = slides[Math.floor(rng() * slides.length)];
        if (m) state = apply(cl, state, m);
      }
      const optimal = optimalFrom(cachedAnalysis(cl), state);
      expect(optimal).not.toBeNull();
      let moves = 0;
      for (;;) {
        const m = hintFor(cl, state);
        expect(m).not.toBeNull();
        if (!m) break;
        expect(legalMoves(cl, state)).toContainEqual(m);
        moves++;
        if (m.kind === 'exit') break;
        state = apply(cl, state, m);
        expect(moves).toBeLessThanOrEqual(optimal ?? 0);
      }
      expect(moves, level.id).toBe(optimal);
    }
  });
});
