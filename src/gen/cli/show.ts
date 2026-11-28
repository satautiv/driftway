// npm run show -- <level-id> [--solve] [--steps] [--file path.json]
// Prints a level as two text panes (low and high). See src/gen/show.ts for the glyphs.
import { parseArgs } from 'node:util';
import { readCatalogue, readLevelFile, readPacks } from '../data';
import { renderLevel } from '../show';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    solve: { type: 'boolean', default: false },
    steps: { type: 'boolean', default: false },
    file: { type: 'string' },
  },
});

const catalogue = readCatalogue();
const levels = values.file ? readLevelFile(values.file) : readPacks().flatMap((p) => p.levels);
const wanted = positionals.length > 0 ? positionals : values.file ? levels.map((l) => l.id) : [];
if (wanted.length === 0) {
  console.error('usage: npm run show -- <level-id> [--solve] [--steps] [--file path.json]');
  process.exit(2);
}
let failed = false;
for (const id of wanted) {
  const level = levels.find((l) => l.id === id);
  if (!level) {
    console.error(`no level "${id}"${values.file ? ` in ${values.file}` : ' in src/data/levels'}`);
    failed = true;
    continue;
  }
  console.log(renderLevel(level, catalogue, { solve: values.solve, steps: values.steps }) + '\n');
}
process.exit(failed ? 1 : 0);
