// SPEC → Testing → Collision, Low overhangs, Sweep. Board spots: x = 3·col + dx, y = 3·row + dy.
//
//   cells   0 1 2      e.g. cell 4 spans x 3–5, y 3–5; its boom overhangs reach x = 2 and x = 6.
//           3 4 5
//           6 7 8
import { describe, expect, it } from 'vitest';
import { canSlide } from '../../src/engine/collision';
import { buildOccupancy, clear, GRID_SIZE, spotIndex, stamp } from '../../src/engine/occupancy';
import type { Dir, SlideResult } from '../../src/engine/types';
import { board, custom, type CellSpec, type BoardOptions } from '../helpers/board';

/** Slide the piece in `cell` toward `dir`, in both modes, and check they agree. */
function slide(
  cells: Record<number, CellSpec>,
  opts: BoardOptions,
  cell: number,
  dir: Dir,
): { res: SlideResult; at: (c: number) => number } {
  const b = board(cells, opts);
  const fast = canSlide(b.cl, b.state, b.at(cell), dir);
  const full = canSlide(b.cl, b.state, b.at(cell), dir, { full: true });
  expect(full).toEqual(fast);
  return { res: fast, at: b.at };
}

const blocked = (k: 1 | 2 | 3, x: number, y: number, layer: 1 | 2, otherPiece: number) => ({
  ok: false,
  k,
  voxel: { x, y, layer },
  otherPiece,
});

describe('occupancy grid', () => {
  it('uses index = layer·121 + (y+1)·11 + (x+1) and value = piece index + 1', () => {
    expect(spotIndex(-1, -1, 0)).toBe(0);
    expect(spotIndex(9, 9, 2)).toBe(GRID_SIZE - 1);
    const b = board({ 4: 'sloop' }, { empty: 0 });
    const g = buildOccupancy(b.cl, b.state);
    const boat = b.at(4);
    expect(g[spotIndex(4, 3, 1)]).toBe(boat + 1); // bow
    expect(g[spotIndex(2, 4, 2)]).toBe(boat + 1); // boom, west overhang
    expect(g[spotIndex(6, 4, 2)]).toBe(boat + 1); // boom, east overhang
    expect(g[spotIndex(4, 3, 2)]).toBe(0);
  });

  it('stamp and clear are incremental and inverse', () => {
    const b = board({ 4: 'sloop', 1: 'pine-ne-lean', 5: 'log-end' }, { empty: 0 });
    const g = buildOccupancy(b.cl, b.state);
    const before = g.slice();
    clear(g, b.cl, b.at(4), 4);
    expect(g[spotIndex(2, 4, 2)]).toBe(0);
    stamp(g, b.cl, b.at(4), 4);
    expect(g).toEqual(before);
    // Moving the boat incrementally matches a rebuild.
    clear(g, b.cl, b.at(4), 4);
    stamp(g, b.cl, b.at(4), 3);
    const moved = b.state.slice();
    moved[3] = b.at(4);
    moved[4] = b.at(3);
    clear(g, b.cl, b.at(3), 3);
    stamp(g, b.cl, b.at(3), 4);
    expect(g).toEqual(buildOccupancy(b.cl, moved));
  });

  it('keeps overhangs past the board edge in the margin', () => {
    // willow-lean-e in the east column leans 1 spot past the board edge.
    const b = board({ 4: 'sloop', 5: 'willow-lean-e' }, { empty: 0 });
    expect(buildOccupancy(b.cl, b.state)[spotIndex(9, 4, 2)]).toBe(b.at(5) + 1);
  });
});

describe('boom vs side neighbours', () => {
  // Boat in cell 1 slides S into the empty centre. Its boom ends at x = 2 and x = 6 sweep
  // y = 2, 3, 4 and reach the middle edge spot (2,1) of cell 3 at k = 3.
  it('a low rock next to the boom allows the slide', () => {
    const { res } = slide({ 1: 'sloop', 3: ['rock-pair', 90] }, { empty: 4 }, 1, 'S');
    expect(res).toEqual({ ok: true });
  });

  it('a pine in the same spot blocks it', () => {
    const { res, at } = slide({ 1: 'sloop', 3: ['pine-edge', 90] }, { empty: 4 }, 1, 'S');
    expect(res).toEqual(blocked(3, 2, 4, 2, at(3)));
  });

  it('a pine in the corner of the side neighbour blocks at the first offset', () => {
    // Boat in the centre slides N; pine at cell 3 (2,0) is hit by the boom at k = 1.
    const { res, at } = slide({ 4: 'sloop', 3: 'pine-corner' }, { empty: 1 }, 4, 'N');
    expect(res).toEqual(blocked(1, 2, 3, 2, at(3)));
    const low = slide({ 4: 'sloop', 3: ['rock-pair', 90] }, { empty: 1 }, 4, 'N');
    expect(low.res).toEqual({ ok: true });
  });
});

describe('tile sliding vertically past the boom', () => {
  // Boat in the centre; the tile in cell 2 slides S into empty cell 5. Its near column
  // (dx = 0, x = 6) passes under the boom's east end at (6, 4).
  it('is blocked by a layer-2 voxel in its near column', () => {
    const { res, at } = slide({ 4: 'sloop', 2: ['birch-row', 90] }, { empty: 5 }, 2, 'S');
    // birch-row at 90° is a wall at dx = 0; (0,2) reaches y = 4 first, at k = 2.
    expect(res).toEqual(blocked(2, 6, 4, 2, at(4)));
  });

  it('is allowed with only layer-1 voxels there', () => {
    const { res } = slide({ 4: 'sloop', 2: 'reeds-edge' }, { empty: 5 }, 2, 'S');
    expect(res).toEqual({ ok: true });
  });

  it('a tall object away from the near column passes', () => {
    const { res } = slide({ 4: 'sloop', 2: 'pine-corner' }, { empty: 5 }, 2, 'S');
    expect(res).toEqual({ ok: true });
  });
});

describe('overhangs above the empty cell', () => {
  // pine-ne-lean at 90° in cell 1 leans its branch over the empty centre, at (5, 3) layer 2.
  it('a branch overhanging the empty cell blocks a tile with a canopy at that spot', () => {
    const { res, at } = slide(
      { 8: 'sloop', 1: ['pine-ne-lean', 90], 3: 'pine-corner' },
      { empty: 4 },
      3,
      'E',
    );
    expect(res).toEqual(blocked(3, 5, 3, 2, at(1)));
  });

  it('a low rock at that spot passes under the branch', () => {
    const { res } = slide(
      { 8: 'sloop', 1: ['pine-ne-lean', 90], 3: ['rock-pair', 90] },
      { empty: 4 },
      3,
      'E',
    );
    expect(res).toEqual({ ok: true });
  });
});

describe('low overhangs', () => {
  // log-end in cell 3 pokes its end over the empty centre at (3, 4) layer 1.
  it('a log end overhanging the empty cell blocks a tile with a low rock at that spot', () => {
    const { res, at } = slide({ 8: 'sloop', 3: 'log-end', 1: 'reeds-edge' }, { empty: 4 }, 1, 'S');
    // reeds-edge (0,2) reaches (3, 4) at k = 2.
    expect(res).toEqual(blocked(2, 3, 4, 1, at(3)));
    const rock = slide({ 8: 'sloop', 3: 'log-end', 1: custom('0,1,1') }, { empty: 4 }, 1, 'S');
    expect(rock.res).toEqual(blocked(3, 3, 4, 1, rock.at(3)));
  });

  it('but not a tile with only a canopy there', () => {
    const { res } = slide(
      { 8: 'sloop', 3: 'log-end', 1: custom('0,0,2 0,1,2 0,2,2') },
      { empty: 4 },
      1,
      'S',
    );
    expect(res).toEqual({ ok: true });
  });

  it("a jetty plank beside the boat blocks the hull's bow as the boat slides past", () => {
    // jetty-plank in cell 1 reaches over the centre at (4, 3); the bow (1,0) gets there at k = 3.
    const { res, at } = slide({ 3: 'sloop', 1: 'jetty-plank' }, { empty: 4 }, 3, 'E');
    expect(res).toEqual(blocked(3, 4, 3, 1, at(1)));
  });

  it("a jetty plank beside the boat blocks the hull's stern", () => {
    // Rotated 180° in cell 7, the plank reaches up to (4, 5), where the stern (1,2) arrives.
    const { res, at } = slide({ 3: 'sloop', 7: ['jetty-plank', 180] }, { empty: 4 }, 3, 'E');
    expect(res).toEqual(blocked(3, 4, 5, 1, at(7)));
  });

  it('a low overhang never hits the boom', () => {
    // log-end in cell 0 reaches into cell 1 at (3, 1) layer 1. The boat slides N into cell 1;
    // its boom crosses x = 3 at layer 2 only, so it passes over the log end.
    const { res } = slide({ 4: 'sloop', 0: 'log-end' }, { empty: 1 }, 4, 'N');
    expect(res).toEqual({ ok: true });
  });
});

describe('board edge', () => {
  it('the boom past the board edge never blocks', () => {
    // Boat on the west edge: its west boom end sits at x = −1, in the margin.
    for (const [cells, empty, cell, dir] of [
      [{ 3: 'sloop' }, 0, 3, 'N'],
      [{ 3: 'sloop' }, 6, 3, 'S'],
      [{ 5: 'sloop' }, 2, 5, 'N'],
      [{ 5: 'sloop' }, 8, 5, 'S'],
    ] as const) {
      expect(slide(cells, { empty }, cell, dir).res).toEqual({ ok: true });
    }
  });

  it('a slide off the board passes through the margin; spots beyond it are free', () => {
    // Exit west from cell 3: voxels end up at x down to −4, outside the 11×11 grid.
    const { res } = slide({ 3: 'sloop', 4: 'birch-row' }, { empty: 0, gate: 'W1' }, 3, 'W');
    expect(res).toEqual({ ok: true });
  });

  it("another piece's overhang in the margin blocks a slide off the board", () => {
    // Cell 0 has a canopy leaning north past the board edge, at (2, −1) in the margin.
    // The boat leaves north from cell 1; its boom's west end (2, 1) gets there at k = 2.
    const { res, at } = slide({ 1: 'sloop', 0: custom('2,0,1 2,-1,2') }, { empty: 4 }, 1, 'N');
    expect(res).toEqual(blocked(2, 2, -1, 2, at(0)));
  });
});

describe('sweep', () => {
  // Boat in the centre; a tile in cell 2 slides S into empty cell 5 past the boom end (6, 4).
  it('rejects a slide whose final position is clear when k = 2 collides', () => {
    // A single canopy at (0,2): y = 3, 4, 5 for k = 1, 2, 3. Only y = 4 is blocked.
    const { res, at } = slide({ 4: 'sloop', 2: custom('0,2,2') }, { empty: 5 }, 2, 'S');
    expect(res).toEqual(blocked(2, 6, 4, 2, at(4)));
  });

  it('rejects a slide whose final position is clear when k = 1 collides', () => {
    // A canopy overhanging south at (0,3): y = 4, 5, 6.
    const { res, at } = slide({ 4: 'sloop', 2: custom('0,3,2') }, { empty: 5 }, 2, 'S');
    expect(res).toEqual(blocked(1, 6, 4, 2, at(4)));
  });

  it('and the same pieces with the canopy moved off the path slide freely', () => {
    const { res } = slide({ 4: 'sloop', 2: custom('1,2,2') }, { empty: 5 }, 2, 'S');
    expect(res).toEqual({ ok: true });
  });
});

describe('canSlide API', () => {
  it('does not change the grid passed in, and throws for a piece off the board', () => {
    const b = board({ 4: 'sloop', 3: 'pine-corner' }, { empty: 1 });
    const g = buildOccupancy(b.cl, b.state);
    const copy = g.slice();
    expect(canSlide(b.cl, b.state, b.at(4), 'N', { grid: g }).ok).toBe(false);
    expect(g).toEqual(copy);
    const s = b.state.slice();
    s[4] = -1;
    expect(() => canSlide(b.cl, s, b.at(4), 'N')).toThrow(RangeError);
  });
});
