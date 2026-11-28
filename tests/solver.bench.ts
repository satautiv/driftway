// Solver benchmark (#22). Reported only; the < 300 ms gate is `npm run perf` (plain Node,
// without Vitest's module-runner overhead). Baseline in docs/PLAN.md §3.11.
import { describe, test } from 'vitest';
import { analyse, solve } from '../src/engine/solver';
import { worstCase } from './helpers/worst';

const cl = worstCase();

describe('solver', () => {
  test('analyse and solve on the 181,440-state fixture', async ({ bench }) => {
    const rows: string[] = [];
    for (const [name, fn] of [
      ['analyse (full component + goal BFS)', () => analyse(cl)],
      ['solve (BFS to the first goal)', () => solve(cl)],
    ] as const) {
      const r = await bench(name, fn).run();
      rows.push(
        `${name.padEnd(38)} mean ${r.latency.mean.toFixed(2)} ms  p99 ${r.latency.p99.toFixed(2)} ms`,
      );
    }
    console.log(`\nsolver benchmark (SPEC target < 300 ms)\n${rows.join('\n')}`);
  });
});
