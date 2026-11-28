// Catalogue measurement (#24): sample random layouts per pack weighting and report how often
// they are solvable, how hard their hardest start is, component sizes and class counts.
//   npm run measure -- [--samples 500] [--seed 1] [--pack p1]
import { parseArgs } from 'node:util';
import { analyse } from '../../engine';
import { readCatalogue } from '../data';
import { PACKS, packConfig } from '../packs';
import { sampleLayout } from '../sample';

const { values } = parseArgs({
  options: {
    samples: { type: 'string', default: '500' },
    seed: { type: 'string', default: '1' },
    pack: { type: 'string', multiple: true },
  },
});
const samples = Number(values.samples);
const catalogue = readCatalogue();

const pct = (n: number, d: number) => `${((100 * n) / Math.max(d, 1)).toFixed(0)}%`;
function quantiles(xs: number[]): string {
  if (xs.length === 0) return '–';
  const s = [...xs].sort((a, b) => a - b);
  const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0;
  return `min ${String(q(0))} · p25 ${String(q(0.25))} · median ${String(q(0.5))} · p75 ${String(q(0.75))} · max ${String(s[s.length - 1])}`;
}
function histogram(xs: number[], edges: number[]): string {
  return edges
    .map((lo, i) => {
      const hi = edges[i + 1];
      const n = xs.filter((x) => x >= lo && (hi === undefined || x < hi)).length;
      return `${String(lo)}${hi === undefined ? '+' : `–${String(hi - 1)}`}: ${String(n)}`;
    })
    .join(' · ');
}

for (const id of values.pack ?? Object.keys(PACKS)) {
  const pack = packConfig(id);
  const rejects: Record<string, number> = {};
  const hardest: number[] = [];
  const sizes: number[] = [];
  const classes: number[] = [];
  let reachBand = 0;
  let solvable = 0;
  const t0 = performance.now();
  for (let i = 0; i < samples; i++) {
    const r = sampleLayout(pack, catalogue, Number(values.seed) * 100_003 + i);
    if ('reject' in r) {
      rejects[r.reject] = (rejects[r.reject] ?? 0) + 1;
      continue;
    }
    const an = analyse(r.cl);
    sizes.push(an.size);
    classes.push(r.cl.classCount);
    if (an.goals === 0) {
      rejects.unsolvable = (rejects.unsolvable ?? 0) + 1;
      continue;
    }
    solvable++;
    hardest.push(an.maxDist + 1);
    if (an.maxDist + 1 >= pack.band[0]) reachBand++;
  }
  const ms = performance.now() - t0;
  console.log(
    `\n## ${pack.id} ${pack.name} (band ${String(pack.band[0])}–${String(pack.band[1])}), ${String(samples)} samples, ${(ms / 1000).toFixed(1)} s`,
  );
  console.log(
    `- solvable: ${String(solvable)} (${pct(solvable, samples)}); rejected: ${JSON.stringify(rejects)}`,
  );
  console.log(
    `- reach the band minimum: ${String(reachBand)} (${pct(reachBand, solvable)} of solvable)`,
  );
  console.log(`- hardest-start optimal: ${quantiles(hardest)}`);
  console.log(`  ${histogram(hardest, [1, 3, 8, 11, 15, 19, 27, 36])}`);
  console.log(`- component size: ${quantiles(sizes)}`);
  console.log(`- classes (boat included): ${quantiles(classes)}`);
}
