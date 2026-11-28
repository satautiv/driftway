// Solver performance gate (#22, SPEC → Solver: a full search under 300 ms in Node).
// Plain Node via tsx, not Vitest, whose module runner adds overhead (PLAN §3.10).
// Runs `analyse` on the 181,440-state fixture 7 times and fails if the median is ≥ 300 ms.
import { analyse, solve } from '../../src/engine/solver';
import { worstCase } from '../helpers/worst';

const LIMIT_MS = 300;
const cl = worstCase();
const times: number[] = [];
let size = 0;
for (let i = 0; i < 7; i++) {
  const t = performance.now();
  size = analyse(cl).size;
  times.push(performance.now() - t);
}
const t = performance.now();
const optimal = solve(cl)?.optimal;
const solveMs = performance.now() - t;
times.sort((a, b) => a - b);
const median = times[3] ?? Infinity;
console.log(
  `analyse, ${String(size)} states: median ${median.toFixed(1)} ms ` +
    `(min ${(times[0] ?? 0).toFixed(1)}, max ${(times[6] ?? 0).toFixed(1)}); ` +
    `solve to the first goal: ${solveMs.toFixed(2)} ms (optimal ${String(optimal)})`,
);
if (size !== 181_440) {
  console.error(`expected 181440 states, got ${String(size)}`);
  process.exit(1);
}
if (median >= LIMIT_MS) {
  console.error(`too slow: ${median.toFixed(1)} ms ≥ ${String(LIMIT_MS)} ms`);
  process.exit(1);
}
