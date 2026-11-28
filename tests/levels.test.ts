// Every committed level (#27, #28, #29): valid, solvable, stored optimal = a fresh solve,
// inside its pack's band (tutorials exempt), and rebuildable from its seed.
import { describe, expect, it } from 'vitest';
import { analyse, compileLevel, pathFrom, type PieceType } from '../src/engine';
import { readCatalogue, readPacks } from '../src/gen/data';
import { generatePack, rebuildLevel } from '../src/gen/generate';
import { formatPack } from '../src/gen/output';
import { PACKS, packConfig } from '../src/gen/packs';
import { tutorialSpec } from '../src/gen/tutorials';
import { validatePacks } from '../src/gen/validate';
import { readFileSync } from 'node:fs';

const catalogue = readCatalogue();
const packs = readPacks();
const types = new Map<string, PieceType>(catalogue.map((t) => [t.id, t]));

describe('committed levels', () => {
  it('packs 1 and 2 exist with 20 and 25 levels', () => {
    const counts = Object.fromEntries(packs.map((p) => [p.name, p.levels.length]));
    expect(counts.p1).toBe(20);
    expect(counts.p2).toBe(25);
  });

  it('validate-levels finds no problem', () => {
    expect(validatePacks(packs, catalogue)).toEqual([]);
  });

  for (const pack of packs) {
    const cfg = PACKS[pack.name];
    if (!cfg) continue;
    describe(pack.name, () => {
      it(`optimal moves fall in ${String(cfg.band[0])}–${String(cfg.band[1])} (tutorials exempt)`, () => {
        for (const l of pack.levels) {
          if (l.tutorial) continue;
          expect(l.optimal, l.id).toBeGreaterThanOrEqual(cfg.band[0]);
          expect(l.optimal, l.id).toBeLessThanOrEqual(cfg.band[1]);
        }
      });

      it('every level rebuilds from its seed', () => {
        for (const l of pack.levels) {
          const r = rebuildLevel(cfg, catalogue, l);
          expect(typeof r === 'string' ? r : r, l.id).toEqual(l);
        }
      });

      it('tutorial levels satisfy their predicates', () => {
        const tutorials = pack.levels.filter((l) => l.tutorial);
        expect(tutorials.map((l) => l.tutorial?.step)).toEqual(
          cfg.tutorials.map((t) => tutorialSpec(t).step),
        );
        for (const l of tutorials) {
          const spec = tutorialSpec(`tutorial-${String(l.tutorial?.step)}`);
          expect(spec.optimal, l.id).toContain(l.optimal);
          const cl = compileLevel(l, catalogue);
          const path = pathFrom(analyse(cl), 0) ?? [];
          expect(spec.test({ cl, types, start: cl.start, path }), l.id).toEqual(l.tutorial);
        }
      });
    });
  }

  it('regenerating p1 with its recorded seed gives the committed file byte for byte', async () => {
    const p1 = packs.find((p) => p.name === 'p1');
    if (!p1) throw new Error('no p1');
    const again = generatePack(packConfig('p1'), catalogue);
    expect(await formatPack(again.levels, p1.file)).toBe(readFileSync(p1.file, 'utf8'));
  }, 60_000);
});
