import { describe, expect, it } from 'vitest';
import { compileLevel, gateCell, rotatedVoxels } from '../../src/engine/compile';
import { DataError } from '../../src/engine/errors';
import { keyNum, stateKey } from '../../src/engine/keys';
import { rotateVoxel, rotateVoxels } from '../../src/engine/rotate';
import type { Rotation, Voxel } from '../../src/engine/types';
import { board, boardLevel, custom } from '../helpers/board';
import { DRAFT_CATALOGUE, byId, loadSpecLevel } from '../helpers/catalogue';

const sortV = (vs: readonly Voxel[]) =>
  [...vs].sort((a, b) => a.layer - b.layer || a.dx - b.dx || a.dy - b.dy);
const triples = (flat: Int8Array) => {
  const out: [number, number, number][] = [];
  for (let i = 0; i < flat.length; i += 3)
    out.push([flat[i] ?? 0, flat[i + 1] ?? 0, flat[i + 2] ?? 0]);
  return out;
};

describe('rotation', () => {
  it('rotating 4× returns the original voxels for every catalogue piece', () => {
    for (const p of DRAFT_CATALOGUE) {
      let v: Voxel[] = p.voxels;
      for (let i = 0; i < 4; i++) v = rotateVoxels(v, 90);
      expect(v, p.id).toEqual(p.voxels);
      expect(rotateVoxels(rotateVoxels(p.voxels, 180), 180), p.id).toEqual(p.voxels);
      expect(rotateVoxels(rotateVoxels(p.voxels, 90), 270), p.id).toEqual(p.voxels);
    }
  });

  it('the draft catalogue covers layer-1, layer-2 and corner overhangs', () => {
    const over = DRAFT_CATALOGUE.flatMap((p) =>
      p.voxels.filter((v) => v.dx < 0 || v.dx > 2 || v.dy < 0 || v.dy > 2),
    );
    expect(over.some((v) => v.layer === 1)).toBe(true);
    expect(over.some((v) => v.layer === 2)).toBe(true);
    expect(over.some((v) => (v.dx < 0 || v.dx > 2) && (v.dy < 0 || v.dy > 2))).toBe(true);
  });

  it.each<[string, Voxel, Rotation, Voxel]>([
    // 90° clockwise: (dx, dy) → (2 − dy, dx)
    ['in-cell, layer 1', { dx: 2, dy: 0, layer: 1 }, 90, { dx: 2, dy: 2, layer: 1 }],
    ['high overhang east → south', { dx: 3, dy: 0, layer: 2 }, 90, { dx: 2, dy: 3, layer: 2 }],
    ['boom west → north', { dx: -1, dy: 1, layer: 2 }, 90, { dx: 1, dy: -1, layer: 2 }],
    ['low overhang east → south', { dx: 3, dy: 1, layer: 1 }, 90, { dx: 1, dy: 3, layer: 1 }],
    ['low overhang south → west', { dx: 1, dy: 3, layer: 1 }, 90, { dx: -1, dy: 1, layer: 1 }],
    ['corner NW → NE', { dx: -1, dy: -1, layer: 2 }, 90, { dx: 3, dy: -1, layer: 2 }],
    ['centre stays', { dx: 1, dy: 1, layer: 2 }, 90, { dx: 1, dy: 1, layer: 2 }],
    // 180°: (dx, dy) → (2 − dx, 2 − dy)
    ['in-cell, 180', { dx: 0, dy: 0, layer: 1 }, 180, { dx: 2, dy: 2, layer: 1 }],
    ['high overhang 180 (−1 → 3)', { dx: -1, dy: 1, layer: 2 }, 180, { dx: 3, dy: 1, layer: 2 }],
    ['low overhang 180 (3 → −1)', { dx: 1, dy: 3, layer: 1 }, 180, { dx: 1, dy: -1, layer: 1 }],
    ['corner 180', { dx: -1, dy: -1, layer: 1 }, 180, { dx: 3, dy: 3, layer: 1 }],
    ['270', { dx: 3, dy: 0, layer: 2 }, 270, { dx: 0, dy: -1, layer: 2 }],
    ['0 is identity', { dx: 3, dy: 0, layer: 2 }, 0, { dx: 3, dy: 0, layer: 2 }],
  ])('%s', (_name, v, rot, expected) => {
    expect(rotateVoxel(v, rot)).toEqual(expected);
  });

  it('caches rotated voxels per (type, rotation)', () => {
    const t = byId('willow-lean-e');
    expect(rotatedVoxels(t, 90)).toBe(rotatedVoxels(t, 90));
    expect(sortV(rotatedVoxels(t, 90))).toEqual(sortV(rotateVoxels(t.voxels, 90)));
  });
});

describe('compileLevel', () => {
  it('compiles the SPEC example level', () => {
    const { level, catalogue } = loadSpecLevel();
    const cl = compileLevel(level, catalogue);
    expect(cl.boat).toBe(0);
    expect(cl.gateCell).toBe(1);
    expect(cl.gateDir).toBe('N');
    expect(Array.from(cl.start)).toEqual([1, 2, 3, 4, -1, 5, 6, 0, 7]);
    // pine-ne-lean at 90°: the leaning branch now overhangs south.
    expect(sortV(cl.pieces[1]?.voxels ?? [])).toEqual(
      sortV([
        { dx: 2, dy: 2, layer: 1 },
        { dx: 2, dy: 2, layer: 2 },
        { dx: 2, dy: 1, layer: 2 },
        { dx: 2, dy: 3, layer: 2 },
      ]),
    );
  });

  it('is frozen', () => {
    const { cl } = board({ 4: 'sloop' }, { empty: 0 });
    expect(Object.isFrozen(cl)).toBe(true);
    expect(Object.isFrozen(cl.pieces)).toBe(true);
    expect(Object.isFrozen(cl.pieces[0])).toBe(true);
    expect(Object.isFrozen(cl.pieces[0]?.voxels)).toBe(true);
  });

  it('stores flat triples and a fast path without centre spots or overhang-free layers', () => {
    // Only layer 2 has overhangs here (the boom), so layer 1 drops out of the fast path.
    const { cl, at } = board({ 4: 'sloop', 1: 'birch-centre', 2: 'pine-corner' }, { empty: 0 });
    const boat = cl.pieces[at(4)];
    expect(cl.overhangLayers).toEqual([false, false, true]);
    expect(triples(boat?.flat ?? new Int8Array()).length).toBe(8);
    expect(triples(boat?.fast ?? new Int8Array()).sort()).toEqual(
      [
        [-1, 1, 2],
        [0, 1, 2],
        [2, 1, 2],
        [3, 1, 2],
      ].sort(),
    );
    expect(cl.pieces[at(1)]?.fast.length).toBe(0); // birch-centre: centre only
    expect(triples(cl.pieces[at(2)]?.fast ?? new Int8Array())).toEqual([[2, 0, 2]]);

    // A log end adds layer-1 overhangs, so layer-1 voxels come back (centre still out).
    const b2 = board({ 4: 'sloop', 1: 'log-end' }, { empty: 0 });
    expect(b2.cl.overhangLayers).toEqual([false, true, true]);
    expect(triples(b2.cl.pieces[b2.at(4)]?.fast ?? new Int8Array()).length).toBe(6);
  });

  it('maps gates per #1 item 11 (N/S index = column, E/W index = row)', () => {
    expect([0, 1, 2].map((i) => gateCell('N', i))).toEqual([0, 1, 2]);
    expect([0, 1, 2].map((i) => gateCell('S', i))).toEqual([6, 7, 8]);
    expect([0, 1, 2].map((i) => gateCell('W', i))).toEqual([0, 3, 6]);
    expect([0, 1, 2].map((i) => gateCell('E', i))).toEqual([2, 5, 8]);
    const { cl } = board({ 4: 'sloop' }, { empty: 0, gate: 'E2' });
    expect([cl.gateCell, cl.gateDir]).toEqual([8, 'E']);
  });

  it('throws on unknown types, a missing boat or a repeated cell', () => {
    const { level, catalogue } = boardLevel({ 4: 'sloop' }, { empty: 0 });
    expect(() =>
      compileLevel(
        { ...level, pieces: [...level.pieces.slice(1), { type: 'nope', rot: 0, cell: 0 }] },
        catalogue,
      ),
    ).toThrow(/unknown piece type "nope"/);
    expect(() =>
      compileLevel(
        { ...level, pieces: level.pieces.map((p) => ({ ...p, type: 'open-water' })) },
        catalogue,
      ),
    ).toThrow(/exactly 1 boat/);
    expect(() =>
      compileLevel(
        { ...level, pieces: level.pieces.map((p, i) => (i === 1 ? { ...p, cell: 1 } : p)) },
        catalogue,
      ),
    ).toThrow(/used twice/);
  });

  it('throws unless there are exactly 8 pieces, so the board keeps one empty cell (#85)', () => {
    const { level, catalogue } = boardLevel({ 4: 'sloop' }, { empty: 0 });
    const full = [...level.pieces, { type: 'open-water', rot: 0 as const, cell: 0 }];
    expect(() => compileLevel({ ...level, pieces: full }, catalogue)).toThrow(DataError);
    expect(() => compileLevel({ ...level, pieces: full }, catalogue)).toThrow(/exactly 8 pieces/);
    const short = level.pieces.filter((p) => p.cell !== 1);
    expect(() => compileLevel({ ...level, pieces: short }, catalogue)).toThrow(/has 7/);
  });
});

describe('classes and interchangeable pieces', () => {
  it('two identical tiles share a class and the same key after swapping', () => {
    const b = board(
      { 4: 'sloop', 1: 'pine-corner', 5: 'pine-corner', 3: 'rock-pair' },
      { empty: 0 },
    );
    const [p1, p5] = [b.at(1), b.at(5)];
    expect(b.cl.pieces[p1]?.classId).toBe(b.cl.pieces[p5]?.classId);
    const swapped = b.state.slice();
    swapped[1] = p5;
    swapped[5] = p1;
    expect(stateKey(b.cl, swapped)).toBe(stateKey(b.cl, b.state));
    expect(keyNum(b.cl, swapped)).toBe(keyNum(b.cl, b.state));
  });

  it('two types differing only at the centre spot share a class (and a key)', () => {
    // birch-centre has voxels only at (1,1); open-water has none.
    const b = board(
      { 4: 'sloop', 1: 'birch-centre', 2: 'open-water' },
      { empty: 0, dropLayers: false },
    );
    expect(b.cl.pieces[b.at(1)]?.classId).toBe(b.cl.pieces[b.at(2)]?.classId);
    const swapped = b.state.slice();
    swapped[1] = b.at(2);
    swapped[2] = b.at(1);
    expect(stateKey(b.cl, swapped)).toBe(stateKey(b.cl, b.state));
    // A real difference outside the centre keeps them apart.
    const c = board(
      { 4: 'sloop', 1: 'pine-edge', 2: 'open-water' },
      { empty: 0, dropLayers: false },
    );
    expect(c.cl.pieces[c.at(1)]?.classId).not.toBe(c.cl.pieces[c.at(2)]?.classId);
  });

  it('the boat never shares a class, even with a boat-shaped obstacle', () => {
    const fake = custom(
      byId('sloop')
        .voxels.map((v) => `${String(v.dx)},${String(v.dy)},${String(v.layer)}`)
        .join(' '),
    );
    const b = board({ 4: 'sloop', 1: fake }, { empty: 0 });
    expect(b.cl.pieces[b.at(4)]?.classId).toBe(0);
    expect(b.cl.pieces[b.at(1)]?.classId).not.toBe(0);
    expect(b.cl.pieces.filter((p) => p.classId === 0)).toHaveLength(1);
    expect(stateKey(b.cl, b.state)[4]).toBe('B');
  });

  it('per-level layer dropping: no low overhangs merges rock-pair and open-water', () => {
    const merged = board({ 7: 'sloop', 1: 'rock-pair', 2: 'open-water' }, { empty: 0 });
    expect(merged.cl.pieces[merged.at(1)]?.classId).toBe(merged.cl.pieces[merged.at(2)]?.classId);

    const kept = board({ 7: 'sloop', 1: 'rock-pair', 2: 'open-water', 6: 'log-end' }, { empty: 0 });
    expect(kept.cl.pieces[kept.at(1)]?.classId).not.toBe(kept.cl.pieces[kept.at(2)]?.classId);

    const off = board(
      { 7: 'sloop', 1: 'rock-pair', 2: 'open-water' },
      { empty: 0, dropLayers: false },
    );
    expect(off.cl.pieces[off.at(1)]?.classId).not.toBe(off.cl.pieces[off.at(2)]?.classId);
  });

  it('same type + rotation always shares a class; strictClasses splits by type', () => {
    const b = board(
      { 4: 'sloop', 1: ['log-end', 90], 2: ['log-end', 90], 3: ['log-end', 0] },
      { empty: 0 },
    );
    expect(b.cl.pieces[b.at(1)]?.classId).toBe(b.cl.pieces[b.at(2)]?.classId);
    expect(b.cl.pieces[b.at(1)]?.classId).not.toBe(b.cl.pieces[b.at(3)]?.classId);

    const s = board(
      { 4: 'sloop', 1: 'birch-centre', 2: 'open-water' },
      { empty: 0, strictClasses: true },
    );
    expect(s.cl.pieces[s.at(1)]?.classId).not.toBe(s.cl.pieces[s.at(2)]?.classId);
  });

  it('stateKey and keyNum encode the same thing', () => {
    const b = board(
      { 4: 'sloop', 1: 'pine-corner', 5: 'pine-corner', 3: 'rock-pair' },
      { empty: 0 },
    );
    const key = stateKey(b.cl, b.state);
    expect(key).toMatch(/^\.[a-zB]{8}$/);
    const digits = Array.from(key)
      .map((ch) => (ch === '.' ? 0 : b.cl.classChars.indexOf(ch) + 1))
      .join('');
    expect(keyNum(b.cl, b.state)).toBe(Number(digits));
    expect(keyNum(b.cl, b.state)).toBeLessThan(2 ** 32);
  });
});
