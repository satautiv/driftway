// Generator (#25, #26): PRNG, sampling and rejection rules, start selection, dedupe, output.
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  compileLevel,
  hashSeed,
  mulberry32,
  pickWeighted,
  solve,
  type Level,
  type PieceType,
  type Voxel,
} from '../../src/engine';
import { CATALOGUE_FILE, readCatalogue } from '../../src/gen/data';
import { canonicalSignature, DuplicateFilter } from '../../src/gen/dedupe';
import { bandTargets, buildLevel, generatePack } from '../../src/gen/generate';
import { packJson } from '../../src/gen/output';
import { packConfig, typeWeight } from '../../src/gen/packs';
import { checkLayout } from '../../src/gen/sample';
import { rotatedVoxels } from '../../src/engine/compile';

const catalogue = readCatalogue();
const p1 = packConfig('p1');
const p2 = packConfig('p2');

describe('prng', () => {
  it('mulberry32 is deterministic and in [0, 1)', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const xs = Array.from({ length: 1000 }, () => a());
    expect(xs).toEqual(Array.from({ length: 1000 }, () => b()));
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(mulberry32(1)()).not.toBe(mulberry32(2)());
  });

  it('pickWeighted never picks a zero weight and follows the weights', () => {
    const rng = mulberry32(7);
    const counts = { a: 0, b: 0, c: 0 };
    for (let i = 0; i < 4000; i++) counts[pickWeighted(rng, ['a', 'b', 'c'] as const, [1, 0, 3])]++;
    expect(counts.b).toBe(0);
    expect(counts.c / counts.a).toBeGreaterThan(2.5);
    expect(counts.c / counts.a).toBeLessThan(3.5);
  });

  it('hashSeed spreads consecutive attempts', () => {
    const seeds = new Set(Array.from({ length: 1000 }, (_, i) => hashSeed(1, i)));
    expect(seeds.size).toBe(1000);
  });
});

describe('pack weights', () => {
  it('pack 1 has no overhang tiles; pack 2 has no willows or low overhangs', () => {
    const allowed = (p: typeof p1) =>
      catalogue.filter((t) => typeWeight(p, t) > 0).map((t) => t.id);
    for (const id of allowed(p1)) {
      const t = catalogue.find((x) => x.id === id);
      expect(
        t?.voxels.some((v) => v.dx < 0 || v.dx > 2 || v.dy < 0 || v.dy > 2),
        id,
      ).toBe(false);
    }
    expect(allowed(p2).some((id) => id.startsWith('willow') || id === 'log-end')).toBe(false);
    const sloop = catalogue.find((t) => t.id === 'sloop');
    if (!sloop) throw new Error('no sloop');
    expect(typeWeight(p1, sloop)).toBe(0);
  });
});

const base = (pieces: Level['pieces'], gate: Level['gate']): Level => ({
  id: 't',
  pack: 'p1',
  pieces,
  gate,
  optimal: 1,
});
const water = (cells: number[]) =>
  cells.map((cell) => ({ type: 'open-water', rot: 0 as const, cell }));

describe('rejection rules (step 2)', () => {
  it('rejects a collision at the start', () => {
    // pine-ne-lean in cell 3 leans east into cell 4's (0, 0), where pine-corner@270 stands.
    const l = base(
      [
        { type: 'sloop', rot: 0, cell: 7 },
        { type: 'pine-ne-lean', rot: 0, cell: 3 },
        { type: 'pine-corner', rot: 270, cell: 4 },
        ...water([0, 1, 2, 5, 6]),
      ],
      { side: 'N', index: 1 },
    );
    expect(checkLayout(l, catalogue)).toEqual({ reject: 'collision' });
  });

  it('rejects a boat that can exit in 1 move', () => {
    const l = base([{ type: 'sloop', rot: 0, cell: 1 }, ...water([0, 2, 3, 5, 6, 7, 8])], {
      side: 'N',
      index: 1,
    });
    expect(checkLayout(l, catalogue)).toEqual({ reject: 'exit-at-start' });
  });

  it('rejects an empty cell that nothing can slide into', () => {
    // Gap in cell 0. Cell 1's branch leans west over (2, 2); cell 3's pine at (2, 3) would hit
    // it sliding north, and cell 1's own branch hits cell 3's lean sliding west.
    const custom: PieceType[] = [
      { id: 'lean-w', kind: 'obstacle', voxels: [{ dx: -1, dy: 2, layer: 2 }], props: [] },
      {
        id: 'pine-lean-n',
        kind: 'obstacle',
        voxels: [
          { dx: 0, dy: -1, layer: 2 },
          { dx: 2, dy: 0, layer: 2 },
        ],
        props: [],
      },
    ];
    const l = base(
      [
        { type: 'sloop', rot: 0, cell: 8 },
        { type: 'lean-w', rot: 0, cell: 1 },
        { type: 'pine-lean-n', rot: 0, cell: 3 },
        ...water([2, 4, 5, 6, 7]),
      ],
      { side: 'N', index: 0 },
    );
    expect(checkLayout(l, [...catalogue, ...custom])).toEqual({ reject: 'stuck' });
  });
});

describe('start selection and grading (steps 4–5)', () => {
  it('band targets spread over the band', () => {
    expect(bandTargets([3, 10], 16)[0]).toBe(3);
    expect(bandTargets([3, 10], 16).at(-1)).toBe(10);
    expect(bandTargets([8, 18], 25).every((t) => t >= 8 && t <= 18)).toBe(true);
  });

  it('band mode hits its target exactly, never above the band max, and matches solve()', () => {
    let built = 0;
    for (let i = 0; i < 40; i++) {
      const target = 8 + (i % 11);
      const r = buildLevel(p2, catalogue, hashSeed(99, i), target);
      if (typeof r === 'string') continue;
      built++;
      expect(r.level.optimal).toBe(target);
      expect(r.level.optimal).toBeLessThanOrEqual(p2.band[1]);
      expect(solve(compileLevel(r.level, catalogue))?.optimal).toBe(r.level.optimal);
      expect(r.level.grade).toBeCloseTo(r.level.optimal + 10 * (r.level.trap ?? 0), 2);
    }
    expect(built).toBeGreaterThan(20);
    // A target above the band is refused for every layout that gets that far.
    const above = Array.from({ length: 10 }, (_, i) =>
      buildLevel(p2, catalogue, hashSeed(98, i), 30),
    );
    expect(above.filter((r) => typeof r !== 'string')).toEqual([]);
    expect(above).toContain('band');
  });
});

/** Mirror a level left–right with mirrored copies of every piece type (new type ids). */
function mirrorLevel(level: Level): { level: Level; extra: PieceType[] } {
  const types = new Map(catalogue.map((t) => [t.id, t]));
  const extra: PieceType[] = [];
  const pieces = level.pieces.map((p, i) => {
    const t = types.get(p.type);
    if (!t) throw new Error(p.type);
    const voxels: Voxel[] = rotatedVoxels(t, p.rot).map((v) => ({ ...v, dx: 2 - v.dx }));
    const id = `mirror-${String(i)}`;
    extra.push({ id, kind: t.kind, voxels, props: [] });
    const col = p.cell % 3;
    return { type: id, rot: 0 as const, cell: p.cell - col + (2 - col) };
  });
  const { side, index } = level.gate;
  const gate =
    side === 'E' || side === 'W'
      ? { side: side === 'E' ? ('W' as const) : ('E' as const), index }
      : { side, index: (2 - index) as 0 | 1 | 2 };
  return { level: { ...level, pieces, gate }, extra };
}

describe('dedupe (step 6)', () => {
  const first = generatePack(p2, catalogue, { count: 1 }).levels[0];
  if (!first) throw new Error('no level');
  const l: Level = first;

  it('detects a mirrored copy built from different type ids', () => {
    const m = mirrorLevel(l);
    const all = [...catalogue, ...m.extra];
    expect(canonicalSignature(compileLevel(m.level, all))).toBe(
      canonicalSignature(compileLevel(l, catalogue)),
    );
    const f = new DuplicateFilter();
    f.add(l, catalogue);
    expect(f.check(m.level, all)).toBe('mirror');
  });

  it('detects the same multiset of piece types', () => {
    const f = new DuplicateFilter();
    f.add(l, catalogue);
    const shuffled = {
      ...l,
      pieces: l.pieces.map((p, i, ps) => ({ ...p, cell: (ps[(i + 1) % ps.length] ?? p).cell })),
    };
    expect(f.check(shuffled, catalogue)).toBe('types');
  });

  it('does not flag a different level', () => {
    const [a, b] = generatePack(p1, catalogue, { count: 6, seed: 5 }).levels;
    const f = new DuplicateFilter();
    if (!a || !b) throw new Error('no levels');
    f.add(a, catalogue);
    expect(f.check(b, catalogue)).toBeNull();
  });
});

describe('pack output (step 7)', () => {
  it('the same seed gives byte-identical output', () => {
    const a = packJson(generatePack(p1, catalogue, { count: 8, seed: 42 }).levels);
    const b = packJson(generatePack(p1, catalogue, { count: 8, seed: 42 }).levels);
    expect(a).toBe(b);
    expect(packJson(generatePack(p1, catalogue, { count: 8, seed: 43 }).levels)).not.toBe(a);
  });

  it('ids run p1-01… with tutorials first, then sorted by grade', () => {
    const levels = generatePack(p1, catalogue, { count: 9, seed: 3 }).levels;
    expect(levels.map((l) => l.id)).toEqual(
      Array.from({ length: 9 }, (_, i) => `p1-0${String(i + 1)}`),
    );
    expect(levels.slice(0, 4).map((l) => l.tutorial?.step)).toEqual([1, 2, 3, 4]);
    const grades = levels.slice(4).map((l) => l.grade ?? 0);
    expect(grades).toEqual([...grades].sort((x, y) => x - y));
  });

  it('--dry-run prints stats and writes nothing', () => {
    const file = CATALOGUE_FILE.replace('pieces.json', 'levels/p1.json');
    const before = statSync(file).mtimeMs;
    const out = execFileSync(
      'npx',
      ['tsx', 'src/gen/cli/gen.ts', '--pack', 'p1', '--count', '5', '--dry-run'],
      {
        encoding: 'utf8',
      },
    );
    expect(out).toContain('5 levels from');
    expect(out).toContain('dry run');
    expect(statSync(file).mtimeMs).toBe(before);
    expect(readFileSync(file, 'utf8')).toContain('"p1-20"');
  }, 30_000);
});
