// Piece rotation around the cell centre (1, 1). SPEC → Data model.
import type { Rotation, Voxel } from './types';

/**
 * Rotate one voxel clockwise. 90° maps (dx, dy) → (2 − dy, dx), which also maps
 * overhangs −1 ↔ 3 (corner overhangs included). The layer never changes.
 */
export function rotateVoxel(v: Voxel, rot: Rotation): Voxel {
  let { dx, dy } = v;
  for (let r = 0; r < rot; r += 90) {
    const t = dx;
    dx = 2 - dy;
    dy = t;
  }
  return { dx, dy, layer: v.layer };
}

export function rotateVoxels(voxels: readonly Voxel[], rot: Rotation): Voxel[] {
  return voxels.map((v) => rotateVoxel(v, rot));
}

/** In-cell spots have dx, dy in 0–2; anything else reaches past the cell edge. */
export function isOverhang(dx: number, dy: number): boolean {
  return dx < 0 || dx > 2 || dy < 0 || dy > 2;
}

/** The centre spot (1, 1) can never be hit (SPEC → What can collide). */
export function isCentre(dx: number, dy: number): boolean {
  return dx === 1 && dy === 1;
}
