// npm run validate-levels: re-check every committed level (#27). Exits 1 on any problem.
import { readCatalogue, readPacks } from '../data';
import { formatProblems, validatePacks } from '../validate';

const t0 = performance.now();
let problems;
let count = 0;
try {
  const packs = readPacks();
  count = packs.reduce((n, p) => n + p.levels.length, 0);
  problems = validatePacks(packs, readCatalogue());
} catch (e) {
  // A schema error names the level and field (DataError from the loaders).
  console.error(`validate-levels: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
}
const secs = ((performance.now() - t0) / 1000).toFixed(1);
if (problems.length > 0) {
  console.error(
    `${String(problems.length)} problem(s) in ${String(count)} levels:\n\n${formatProblems(problems)}`,
  );
  process.exit(1);
}
console.log(`validate-levels: all ${String(count)} levels OK (${secs} s)`);
