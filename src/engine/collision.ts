// Swept collision test (SPEC → Moves, Engine → Occupancy and collision).
import type { CompiledLevel } from './compile';
import { buildOccupancy, cellOf, cellX, cellY, GRID_SIZE, inGrid, spotIndex } from './occupancy';
import { DIR_VEC, type BoardState, type Dir, type Layer, type SlideResult } from './types';

export interface SlideOptions {
  /** Check every voxel instead of the fast-path subset (debug and tests). */
  full?: boolean;
  /** A grid already built for `state` (it is read, never changed). */
  grid?: Uint8Array;
}

const OK: SlideResult = Object.freeze({ ok: true });
const scratch = new Uint8Array(GRID_SIZE);

/**
 * Low-level core: can `pieceIdx`, sitting in `cell`, slide one cell (3 spots) toward `dir`
 * on `grid`? For k = 1, 2, 3 every voxel is shifted by k·dir and checked; the first
 * occupied entry (in k, then voxel order) is returned.
 *
 * The moving piece's own entries count as free. That is the same as the SPEC's "clear the
 * piece, test, restore", without writing to the grid. Spots outside the margin are free.
 */
export function slideOnGrid(
  cl: CompiledLevel,
  grid: Uint8Array,
  pieceIdx: number,
  cell: number,
  dir: Dir,
  full = false,
): SlideResult {
  const piece = cl.pieces[pieceIdx];
  if (!piece) throw new RangeError(`no piece ${String(pieceIdx)}`);
  const vox = full ? piece.flat : piece.fast;
  const { dx: sx, dy: sy } = DIR_VEC[dir];
  const ox = cellX(cell);
  const oy = cellY(cell);
  const self = pieceIdx + 1;
  for (let k = 1; k <= 3; k++) {
    for (let i = 0; i < vox.length; i += 3) {
      const layer = vox[i + 2] ?? 0;
      if (layer === 0) continue; // layer 0 never collides
      const x = ox + (vox[i] ?? 0) + k * sx;
      const y = oy + (vox[i + 1] ?? 0) + k * sy;
      if (!inGrid(x, y)) continue;
      const v = grid[spotIndex(x, y, layer)] ?? 0;
      if (v !== 0 && v !== self) {
        return {
          ok: false,
          k: k as 1 | 2 | 3,
          voxel: { x, y, layer: layer as Layer },
          otherPiece: v - 1,
        };
      }
    }
  }
  return OK;
}

/** SPEC `canSlide(state, pieceIdx, dir)`, with collision info for the bump animation. */
export function canSlide(
  cl: CompiledLevel,
  state: BoardState,
  pieceIdx: number,
  dir: Dir,
  opts: SlideOptions = {},
): SlideResult {
  const cell = cellOf(state, pieceIdx);
  if (cell < 0) throw new RangeError(`piece ${String(pieceIdx)} is not on the board`);
  const grid = opts.grid ?? buildOccupancy(cl, state, scratch);
  return slideOnGrid(cl, grid, pieceIdx, cell, dir, opts.full ?? false);
}
