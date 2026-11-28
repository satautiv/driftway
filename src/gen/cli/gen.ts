// npm run gen -- --pack p2 [--count 25] [--seed 42] [--require tutorial-3] [--dry-run] [--verbose]
// Writes src/data/levels/<pack>.json (SPEC → Level generator). Without --seed it uses the
// seed recorded in src/gen/packs.ts, so a plain run rebuilds the committed pack.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { LEVELS_DIR, readCatalogue } from '../data';
import { generatePack } from '../generate';
import { formatPack } from '../output';
import { packConfig } from '../packs';
import { packReport } from '../report';

const { values } = parseArgs({
  options: {
    pack: { type: 'string' },
    count: { type: 'string' },
    seed: { type: 'string' },
    require: { type: 'string' },
    'dry-run': { type: 'boolean', default: false },
    verbose: { type: 'boolean', default: false },
  },
});
if (!values.pack) {
  console.error(
    'usage: npm run gen -- --pack p1 [--count 20] [--seed 1] [--require tutorial-1] [--dry-run] [--verbose]',
  );
  process.exit(2);
}
const pack = packConfig(values.pack);
const catalogue = readCatalogue();
const t0 = performance.now();
const result = generatePack(pack, catalogue, {
  ...(values.seed !== undefined && { seed: Number(values.seed) }),
  ...(values.count !== undefined && { count: Number(values.count) }),
  ...(values.require !== undefined && { require: values.require }),
  onLevel: (l, slot) => {
    if (values.verbose) {
      console.log(
        `slot ${String(slot + 1)}: optimal ${String(l.optimal)}, trap ${String(l.trap)}, seed ${String(l.seed)}`,
      );
    } else process.stdout.write('.');
  },
});
const secs = ((performance.now() - t0) / 1000).toFixed(1);
console.log(
  `\n${String(result.levels.length)} levels from ${String(result.attempts)} layouts in ${secs} s`,
);
console.log(`rejected: ${JSON.stringify(result.rejects)}`);
console.log('\n' + packReport(`${pack.id} ${pack.name}`, result.levels));

if (values['dry-run']) {
  console.log('\n(dry run: nothing written)');
} else {
  const file = join(LEVELS_DIR, `${pack.id}.json`);
  writeFileSync(file, await formatPack(result.levels, file));
  console.log(`\nwrote ${file}`);
}
