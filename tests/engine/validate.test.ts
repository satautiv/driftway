import { describe, expect, it } from 'vitest';
import type { Level, PieceType } from '../../src/engine/types';
import { validateCatalogue, validateLevel, type ValidationCode } from '../../src/engine/validate';
import { boardLevel, custom } from '../helpers/board';
import { byId, DRAFT_CATALOGUE, loadSpecLevel } from '../helpers/catalogue';

const codes = (errs: { code: ValidationCode }[]) => errs.map((e) => e.code);

/** A valid level to break one rule at a time. */
function base(): { level: Level; catalogue: PieceType[] } {
  return boardLevel({ 4: 'sloop', 0: 'pine-corner', 2: 'log-end', 6: 'rock-pair' }, { empty: 1 });
}

describe('validateLevel: valid levels', () => {
  it('passes the SPEC example level', () => {
    const { level, catalogue } = loadSpecLevel();
    expect(validateLevel(level, catalogue)).toEqual([]);
  });

  it('passes the base fixture', () => {
    const { level, catalogue } = base();
    expect(validateLevel(level, catalogue)).toEqual([]);
  });

  it('passes a layer-1 overhang (log end over the empty cell)', () => {
    const { level, catalogue } = boardLevel({ 7: 'sloop', 3: 'log-end' }, { empty: 4 });
    expect(validateLevel(level, catalogue)).toEqual([]);
  });

  it('passes corner overhangs on both layers', () => {
    // test-corner-high leans to (−1, −1) layer 2; test-corner-low pokes to (3, 3) layer 1.
    const { level, catalogue } = boardLevel(
      { 7: 'sloop', 8: 'test-corner-high', 0: 'test-corner-low' },
      { empty: 4 },
    );
    expect(validateLevel(level, catalogue)).toEqual([]);
  });
});

describe('validateLevel: one failing fixture per rule', () => {
  it('PIECE_COUNT: ≠ 8 pieces', () => {
    const { level, catalogue } = base();
    expect(codes(validateLevel({ ...level, pieces: level.pieces.slice(0, 7) }, catalogue))).toEqual(
      ['PIECE_COUNT'],
    );
  });

  it('BOAT_COUNT: no boat, or two', () => {
    const { level, catalogue } = base();
    const none = level.pieces.map((p) => (p.type === 'sloop' ? { ...p, type: 'open-water' } : p));
    expect(codes(validateLevel({ ...level, pieces: none }, catalogue))).toEqual(['BOAT_COUNT']);
    const two = boardLevel({ 4: 'sloop', 8: 'sloop' }, { empty: 1 });
    expect(codes(validateLevel(two.level, two.catalogue))).toEqual(['BOAT_COUNT']);
  });

  it('DUPLICATE_CELL: repeated cell', () => {
    const { level, catalogue } = base();
    const pieces = level.pieces.map((p, i) => (i === 7 ? { ...p, cell: 0 } : p));
    const errs = validateLevel({ ...level, pieces }, catalogue);
    expect(codes(errs)).toEqual(['DUPLICATE_CELL']);
    expect(errs[0]?.path).toBe('pieces[7].cell');
  });

  it('CELL_RANGE: cell outside 0–8', () => {
    const { level, catalogue } = base();
    const pieces = level.pieces.map((p, i) => (i === 3 ? { ...p, cell: 9 } : p));
    expect(codes(validateLevel({ ...level, pieces }, catalogue))).toEqual(['CELL_RANGE']);
  });

  it('UNKNOWN_TYPE: unknown piece type', () => {
    const { level, catalogue } = base();
    const pieces = level.pieces.map((p, i) => (i === 2 ? { ...p, type: 'oak' } : p));
    const errs = validateLevel({ ...level, pieces }, catalogue);
    expect(codes(errs)).toEqual(['UNKNOWN_TYPE']);
    expect(errs[0]?.message).toContain('"oak"');
  });

  it('LAYER0_OVERHANG: an overhang on layer 0', () => {
    const { level, catalogue } = boardLevel(
      { 4: 'sloop', 0: custom('0,0,0 3,0,0', 'decal-out') },
      { empty: 1 },
    );
    const errs = validateLevel(level, catalogue);
    expect(codes(errs)).toEqual(['LAYER0_OVERHANG']);
    expect(errs[0]?.path).toBe('decal-out.voxels[1]');
  });

  it('OVERHANG_RANGE: farther than 1 spot in either axis (dx or dy)', () => {
    for (const v of ['4,1,2', '1,-2,1', '-2,-2,2']) {
      const { level, catalogue } = boardLevel({ 4: 'sloop', 0: custom(v) }, { empty: 1 });
      expect(codes(validateLevel(level, catalogue)), v).toEqual(['OVERHANG_RANGE']);
    }
  });

  it('START_COLLISION: overhang vs in-cell voxel', () => {
    // pine-edge at 90° stands at cell 3 (2,1): exactly where the boat's boom reaches.
    const { level, catalogue } = boardLevel({ 4: 'sloop', 3: ['pine-edge', 90] }, { empty: 1 });
    const errs = validateLevel(level, catalogue);
    expect(codes(errs)).toEqual(['START_COLLISION']);
    expect(errs[0]?.message).toMatch(/spot \(2, 4\) on layer 2 \(in-cell vs overhang\)/);
  });

  it('START_COLLISION: overhang vs overhang, on layer 1', () => {
    // A low corner overhang from cell 0 and a low south overhang from cell 1 both reach
    // (3, 3), the top-left spot of the empty centre.
    const { level, catalogue } = boardLevel(
      { 8: 'sloop', 0: custom('2,2,1 3,3,1'), 1: custom('0,2,1 0,3,1') },
      { empty: 4 },
    );
    const errs = validateLevel(level, catalogue);
    expect(codes(errs)).toEqual(['START_COLLISION']);
    expect(errs[0]?.message).toMatch(/spot \(3, 3\) on layer 1 \(overhang vs overhang\)/);
    // The same reach on different layers is fine: layers never mix.
    const mixed = boardLevel(
      { 8: 'sloop', 0: custom('2,2,1 3,3,1'), 1: custom('0,2,2 0,3,2') },
      { empty: 4 },
    );
    expect(validateLevel(mixed.level, mixed.catalogue)).toEqual([]);
  });

  it('START_COLLISION: in the margin past the board edge', () => {
    const { level, catalogue } = boardLevel(
      { 4: 'sloop', 0: custom('2,0,2 2,-1,2'), 1: custom('0,0,2 -1,-1,2') },
      { empty: 8 },
    );
    expect(codes(validateLevel(level, catalogue))).toEqual(['START_COLLISION']);
  });

  it('GATE_INDEX: gate index out of range', () => {
    const { level, catalogue } = base();
    const bad = { ...level, gate: { side: 'N', index: 3 } } as unknown as Level;
    expect(codes(validateLevel(bad, catalogue))).toEqual(['GATE_INDEX']);
    const side = { ...level, gate: { side: 'X', index: 1 } } as unknown as Level;
    expect(codes(validateLevel(side, catalogue))).toEqual(['GATE_SIDE']);
  });

  it('BAD_ROTATION: rotation not a multiple of 90', () => {
    const { level, catalogue } = base();
    const pieces = level.pieces.map((p, i) => (i === 0 ? { ...p, rot: 45 } : p)) as Level['pieces'];
    expect(codes(validateLevel({ ...level, pieces }, catalogue))).toEqual(['BAD_ROTATION']);
  });
});

describe('validateCatalogue', () => {
  it('passes the draft catalogue', () => {
    expect(validateCatalogue(DRAFT_CATALOGUE)).toEqual([]);
  });

  it('rejects duplicate ids, a missing or second boat, bad voxels', () => {
    expect(codes(validateCatalogue([...DRAFT_CATALOGUE, byId('pine-edge')]))).toEqual([
      'DUPLICATE_ID',
    ]);
    expect(codes(validateCatalogue(DRAFT_CATALOGUE.filter((t) => t.kind !== 'boat')))).toEqual([
      'BOAT_TYPE_COUNT',
    ]);
    expect(
      codes(validateCatalogue([...DRAFT_CATALOGUE, { ...byId('sloop'), id: 'canoe' }])),
    ).toEqual(['BOAT_TYPE_COUNT']);
    expect(codes(validateCatalogue([byId('sloop'), custom('0,0,1 0,0,1')]))).toEqual([
      'DUPLICATE_VOXEL',
    ]);
    expect(codes(validateCatalogue([byId('sloop'), custom('3,1,0')]))).toEqual(['LAYER0_OVERHANG']);
    expect(codes(validateCatalogue([byId('sloop'), custom('0,4,1')]))).toEqual(['OVERHANG_RANGE']);
  });
});
