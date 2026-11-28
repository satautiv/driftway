// Occupancy grid (SPEC → Engine → Occupancy and collision): 11×11×3 spots, the 9×9 board
// plus a 1-spot margin for overhangs. Entry = piece index + 1, 0 = free.
import type { CompiledLevel } from './compile';
import type { BoardState } from './types';

export const GRID_W = 11;
export const LAYER_SIZE = GRID_W * GRID_W;
export const GRID_SIZE = LAYER_SIZE * 3;

/** Grid index of board spot (x, y) on `layer`; x and y in −1…9. */
export function spotIndex(x: number, y: number, layer: number): number {
  return layer * LAYER_SIZE + (y + 1) * GRID_W + (x + 1);
}

/** True if (x, y) is inside the 11×11 grid (the board plus its margin). */
export function inGrid(x: number, y: number): boolean {
  return x >= -1 && x <= 9 && y >= -1 && y <= 9;
}

export const cellX = (cell: number): number => (cell % 3) * 3;
export const cellY = (cell: number): number => ((cell / 3) | 0) * 3;

/**
 * Write piece `pieceIdx` into the grid as if it sat in `cell`. Layer 0 never collides
 * (SPEC → Board), so it is not stamped. Voxels outside the margin are dropped.
 */
export function stamp(grid: Uint8Array, cl: CompiledLevel, pieceIdx: number, cell: number): void {
  const flat = cl.pieces[pieceIdx]?.flat;
  if (!flat) return;
  const ox = cellX(cell);
  const oy = cellY(cell);
  const id = pieceIdx + 1;
  for (let i = 0; i < flat.length; i += 3) {
    const layer = flat[i + 2] ?? 0;
    if (layer === 0) continue;
    const x = ox + (flat[i] ?? 0);
    const y = oy + (flat[i + 1] ?? 0);
    if (inGrid(x, y)) grid[spotIndex(x, y, layer)] = id;
  }
}

/** Remove piece `pieceIdx` (sitting in `cell`) from the grid. Only its own entries are freed. */
export function clear(grid: Uint8Array, cl: CompiledLevel, pieceIdx: number, cell: number): void {
  const flat = cl.pieces[pieceIdx]?.flat;
  if (!flat) return;
  const ox = cellX(cell);
  const oy = cellY(cell);
  const id = pieceIdx + 1;
  for (let i = 0; i < flat.length; i += 3) {
    const layer = flat[i + 2] ?? 0;
    if (layer === 0) continue;
    const x = ox + (flat[i] ?? 0);
    const y = oy + (flat[i + 1] ?? 0);
    if (!inGrid(x, y)) continue;
    const j = spotIndex(x, y, layer);
    if (grid[j] === id) grid[j] = 0;
  }
}

/** Full grid for `state`. Reuses `grid` if given. */
export function buildOccupancy(
  cl: CompiledLevel,
  state: BoardState,
  grid: Uint8Array = new Uint8Array(GRID_SIZE),
): Uint8Array {
  grid.fill(0);
  for (let c = 0; c < 9; c++) {
    const p = state[c] ?? -1;
    if (p >= 0) stamp(grid, cl, p, c);
  }
  return grid;
}

/** Cell that holds `pieceIdx`, or −1. */
export function cellOf(state: BoardState, pieceIdx: number): number {
  for (let c = 0; c < 9; c++) if (state[c] === pieceIdx) return c;
  return -1;
}
