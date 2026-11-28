import { describe, expect, it } from 'vitest';
import type { SchemaMatchesSpec } from '../../src/engine/schema';
import { DataError, loadCatalogue, loadLevel, loadPack } from '../../src/engine/load';
import { byId, DRAFT_CATALOGUE, SPEC_LEVEL } from '../helpers/catalogue';

// Verbatim from SPEC → Data model.
const SPEC_PIECE = {
  id: 'pine-ne-lean',
  kind: 'obstacle',
  voxels: [
    { dx: 2, dy: 0, layer: 1 },
    { dx: 2, dy: 0, layer: 2 },
    { dx: 1, dy: 0, layer: 2 },
    { dx: 3, dy: 0, layer: 2 },
  ],
  props: [{ model: 'pine', dx: 2, dy: 0, scale: 1.1 }],
};

const clone = <T>(x: T): T => structuredClone(x);

// Fails to compile if the zod schemas drift from the SPEC types.
const schemaMatchesSpec: SchemaMatchesSpec = true;

describe('loadCatalogue', () => {
  it('schemas match the SPEC types field for field', () => {
    expect(schemaMatchesSpec).toBe(true);
  });

  it('parses the SPEC example piece', () => {
    // A catalogue needs its one boat type too (validateCatalogue runs on load).
    const [, p] = loadCatalogue([byId('sloop'), SPEC_PIECE]);
    expect(p).toEqual(SPEC_PIECE);
    expect(() => loadCatalogue([SPEC_PIECE])).toThrow(/exactly 1 boat type/);
  });

  it('parses the whole draft catalogue', () => {
    expect(loadCatalogue(clone(DRAFT_CATALOGUE))).toHaveLength(DRAFT_CATALOGUE.length);
  });

  it('rejects bad shapes with the piece id and path', () => {
    const bad = clone(SPEC_PIECE);
    bad.voxels[1] = { dx: 4, dy: 0, layer: 2 };
    expect(() => loadCatalogue([bad])).toThrow(
      /piece pine-ne-lean: voxels\[1\]\.dx: dx must be ≤ 3/,
    );
    expect(() => loadCatalogue([{ ...SPEC_PIECE, kind: 'tree' }])).toThrow(/kind must be/);
    expect(() => loadCatalogue([{ ...SPEC_PIECE, voxels: [{ dx: 0, dy: 0, layer: 3 }] }])).toThrow(
      /voxels\[0\]\.layer: layer must be 0, 1 or 2/,
    );
    expect(() => loadCatalogue({})).toThrow(DataError);
  });
});

describe('loadLevel / loadPack', () => {
  it('parses the SPEC example level', () => {
    expect(loadLevel(clone(SPEC_LEVEL))).toEqual(SPEC_LEVEL);
    expect(loadPack([clone(SPEC_LEVEL)])).toEqual([SPEC_LEVEL]);
  });

  it('accepts a level without a seed', () => {
    const noSeed: Partial<typeof SPEC_LEVEL> = clone(SPEC_LEVEL);
    delete noSeed.seed;
    expect(loadLevel(noSeed)).toEqual(noSeed);
  });

  it('rejects a level with 7 pieces', () => {
    const l = clone(SPEC_LEVEL);
    l.pieces.pop();
    expect(() => loadLevel(l)).toThrow('level p1-07: pieces: a level needs exactly 8 pieces');
  });

  it('rejects a bad rotation', () => {
    const l = clone(SPEC_LEVEL);
    l.pieces[2] = { type: 'rock-pair', rot: 45, cell: 1 };
    expect(() => loadLevel(l)).toThrow('level p1-07: pieces[2].rot: rot must be 0, 90, 180 or 270');
  });

  it('rejects a cell of 9', () => {
    const l = clone(SPEC_LEVEL);
    l.pieces[3] = { type: 'open-water', rot: 0, cell: 9 };
    expect(() => loadLevel(l)).toThrow('level p1-07: pieces[3].cell: cell must be ≤ 8');
  });

  it('rejects a bad gate and names the level inside a pack', () => {
    const ok = clone(SPEC_LEVEL);
    const bad = { ...clone(SPEC_LEVEL), id: 'p1-08', gate: { side: 'X', index: 3 } };
    expect(() => loadPack([ok, bad])).toThrow(
      /level p1-08: gate\.side: gate side must be N, E, S or W; gate\.index: gate index must be 0, 1 or 2/,
    );
  });

  it('names a level without an id by its index', () => {
    expect(() => loadPack([{}])).toThrow(/^level #0: /);
  });
});
