// Board ↔ world mapping (SPEC → Scene and camera): 1 spot = 1 world unit, the 9×9 board
// centred at the origin, +X = east, +Z = south (row 0 = north is away from the camera), +Y up.
import type { Dir, Layer } from '../game/types';

/** Tile plate width: 3 spots minus a 0.1 gap that shows the tile edges. */
export const PLATE = 2.9;
export const PLATE_THICK = 0.25;

/** Height bands per layer: [bottom, top]. Layer 0 is the plate surface. */
export const LAYER_BAND: Readonly<Record<Layer, readonly [number, number]>> = {
  0: [0, 0.05],
  1: [0, 0.9],
  2: [1.1, 2.2],
};
/** The sloop's boom and sail foot, inside the layer-2 band. */
export const BOOM_BAND = [1.3, 1.6] as const;

/** Centre of spot (x, y) in world X/Z. */
export function spotToWorld(x: number, y: number): { x: number; z: number } {
  return { x: x - 4, z: y - 4 };
}

/** Centre of a cell in world X/Z. */
export function cellToWorld(cell: number): { x: number; z: number } {
  return { x: (cell % 3) * 3 - 3, z: Math.floor(cell / 3) * 3 - 3 };
}

/** Piece-local voxel (dx, dy relative to the cell's top-left spot) → offset from the cell centre. */
export function localToTile(dx: number, dy: number): { x: number; z: number } {
  return { x: dx - 1, z: dy - 1 };
}

/** World X/Z → cell, or −1 off the board. */
export function worldToCell(x: number, z: number): number {
  const col = Math.floor((x + 4.5) / 3);
  const row = Math.floor((z + 4.5) / 3);
  if (col < 0 || col > 2 || row < 0 || row > 2) return -1;
  return row * 3 + col;
}

/** Unit step per direction in world X/Z. */
export const DIR_WORLD: Readonly<Record<Dir, { x: number; z: number }>> = {
  N: { x: 0, z: -1 },
  E: { x: 1, z: 0 },
  S: { x: 0, z: 1 },
  W: { x: -1, z: 0 },
};

/** Centre of the gate opening on the board edge, in world X/Z. */
export function gateToWorld(side: Dir, index: number): { x: number; z: number } {
  const along = index * 3 - 3;
  switch (side) {
    case 'N':
      return { x: along, z: -4.5 };
    case 'S':
      return { x: along, z: 4.5 };
    case 'W':
      return { x: -4.5, z: along };
    case 'E':
      return { x: 4.5, z: along };
  }
}
