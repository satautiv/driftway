// Shared colours and materials (one material per colour, reused by every mesh).
import * as THREE from 'three';
import { markShared } from './resources';

export const COLORS = {
  bed: 0x0e2326,
  rim: 0x6b5a3e,
  lake: 0x1d4f57,
  river: 0x3f9aa6,
  gateArrow: 0xf3e6b0,
  plate: 0x4fa7ad,
  plateEdge: 0xd8c79a,
  lily: 0x6fae4a,
  // Low (layer 1): squat, warm and grey.
  rock: 0x8d9196,
  reeds: 0xb9a660,
  wood: 0x8a5a33,
  // High (layer 2): tall and green.
  pine: 0x1f6b3a,
  willow: 0x8fbf3f,
  birch: 0x57a35a,
  trunk: 0x4a3524,
  // The sloop.
  hull: 0xf0e3c8,
  sail: 0xffffff,
  boom: 0xffffff,
  accent: 0xd9534f,
  // Feedback.
  flash: 0xff2a2a,
  hint: 0xffd84a,
} as const;

const cache = new Map<string, THREE.MeshStandardMaterial>();

/** A shared flat-shaded material for a colour. */
export function mat(
  color: number,
  opts: { transparent?: boolean } = {},
): THREE.MeshStandardMaterial {
  const key = `${String(color)}:${opts.transparent ? 't' : ''}`;
  let m = cache.get(key);
  if (!m) {
    m = markShared(
      new THREE.MeshStandardMaterial({
        color,
        flatShading: true,
        roughness: 0.85,
        metalness: 0,
        transparent: opts.transparent ?? false,
      }),
    );
    cache.set(key, m);
  }
  return m;
}

/** Colour for a placeholder voxel from its piece type and layer. */
export function voxelColor(typeId: string, layer: number): number {
  if (layer === 2) {
    if (typeId.includes('willow')) return COLORS.willow;
    if (typeId.includes('birch') || typeId.includes('branch')) return COLORS.birch;
    return COLORS.pine;
  }
  if (typeId.includes('rock')) return COLORS.rock;
  if (typeId.includes('reeds')) return COLORS.reeds;
  if (typeId.includes('fallen')) return COLORS.wood;
  return COLORS.wood;
}
