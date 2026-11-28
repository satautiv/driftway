import { describe, expect, it } from 'vitest';
import { PACK_NAMES, packs } from '../../src/game/levels';
import { boardSnapshot, rotateProp } from '../../src/game/snapshot';
import { compileLevel, rotateVoxel } from '../../src/engine';
import { PACKS } from '../../src/gen/packs';
import { readCatalogue } from '../../src/gen/data';

describe('bundled levels', () => {
  it('uses the generator pack names', () => {
    for (const p of packs) expect(PACK_NAMES[p.id]).toBe(PACKS[p.id]?.name);
  });

  it('rotates props exactly like voxels', () => {
    for (const rot of [0, 90, 180, 270] as const) {
      const v = rotateVoxel({ dx: 3, dy: 1, layer: 2 }, rot);
      const p = rotateProp({ model: 'pine', dx: 3, dy: 1 }, rot);
      expect([p.dx, p.dy]).toEqual([v.dx, v.dy]);
      expect(p.rot).toBe(rot);
    }
  });

  it('snapshots every piece in its start cell with rotated voxels', () => {
    const catalogue = readCatalogue();
    const level = packs[0]?.levels[4];
    if (!level) throw new Error('no p1-05');
    const snap = boardSnapshot(compileLevel(level, catalogue), catalogue);
    expect(snap.pieces.map((p) => p.cell).sort()).toEqual(level.pieces.map((p) => p.cell).sort());
    const boat = snap.pieces.find((p) => p.kind === 'boat');
    expect(boat?.voxels.filter((v) => v.overhang)).toHaveLength(2);
  });
});
