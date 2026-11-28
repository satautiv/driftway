// Piece catalogue v1 (#24): src/data/pieces.json.
import { describe, expect, it } from 'vitest';
import piecesJson from '../../src/data/pieces.json';
import { loadCatalogue } from '../../src/engine/load';
import { isCentre, isOverhang, rotateVoxels } from '../../src/engine/rotate';
import { validateCatalogue } from '../../src/engine/validate';
import type { Rotation, Voxel } from '../../src/engine/types';
import { SPEC_LEVEL } from '../helpers/catalogue';

const catalogue = loadCatalogue(piecesJson);
const obstacles = catalogue.filter((t) => t.kind === 'obstacle');
const sortKey = (vs: readonly Voxel[]) =>
  vs
    .map((v) => `${String(v.layer)}:${String(v.dx)},${String(v.dy)}`)
    .sort()
    .join(' ');

describe('piece catalogue v1', () => {
  it('passes validateCatalogue', () => {
    expect(validateCatalogue(catalogue)).toEqual([]);
  });

  it('has the sloop and 14–18 obstacle types', () => {
    expect(catalogue.filter((t) => t.kind === 'boat').map((t) => t.id)).toEqual(['sloop']);
    expect(obstacles.length).toBeGreaterThanOrEqual(14);
    expect(obstacles.length).toBeLessThanOrEqual(18);
  });

  it('rotating 4 times returns the original voxels for every piece', () => {
    for (const t of catalogue) {
      let v = t.voxels;
      for (let i = 0; i < 4; i++) v = rotateVoxels(v, 90);
      expect(v, t.id).toEqual(t.voxels);
    }
  });

  it('contains every type the SPEC example level uses', () => {
    const ids = new Set(catalogue.map((t) => t.id));
    for (const p of SPEC_LEVEL.pieces) expect(ids.has(p.type), p.type).toBe(true);
  });

  it('has ≥ 3 types with layer-1 overhangs, no corner overhangs and no layer-0 voxels', () => {
    const low = obstacles.filter((t) =>
      t.voxels.some((v) => v.layer === 1 && isOverhang(v.dx, v.dy)),
    );
    expect(low.length).toBeGreaterThanOrEqual(3);
    for (const t of catalogue) {
      for (const v of t.voxels) {
        const corner = (v.dx < 0 || v.dx > 2) && (v.dy < 0 || v.dy > 2);
        expect(corner, `${t.id} corner overhang`).toBe(false);
        expect(v.layer, `${t.id} layer 0`).not.toBe(0);
      }
    }
  });

  it('every type has props and theme tags', () => {
    for (const t of catalogue) {
      expect(t.props.length, t.id).toBeGreaterThan(0);
      expect(t.tags?.length ?? 0, t.id).toBeGreaterThan(0);
    }
  });

  it('obstacle shapes are distinct: no two types share a class in any rotation', () => {
    // Class = layers 1–2 minus the centre. Only open water and the centred birch may share
    // (both are empty for collisions; the birch is scenery by design).
    const seen = new Map<string, string>();
    const clashes: string[] = [];
    for (const t of obstacles) {
      const mine = new Set<string>();
      for (const rot of [0, 90, 180, 270] as Rotation[]) {
        const k = sortKey(rotateVoxels(t.voxels, rot).filter((v) => !isCentre(v.dx, v.dy)));
        if (mine.has(k)) continue;
        mine.add(k);
        const other = seen.get(k);
        if (other !== undefined && other !== t.id)
          clashes.push(`${other} ~ ${t.id}@${String(rot)}`);
        seen.set(k, t.id);
      }
    }
    expect(clashes).toEqual(['open-water ~ birch-centre@0']);
  });
});
