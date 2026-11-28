// Per-pack generator settings (PLAN §2.4, SPEC → Level generator → target bands).
import type { PieceType } from '../engine';

export type StartMode =
  /** The farthest-from-goal state with optimal ≤ band max (#1 item 4), at a per-slot target. */
  | 'band'
  /** The reachable state with the greatest distance (SPEC step 4). */
  | 'hardest';

export interface PackConfig {
  id: string;
  name: string;
  /** Levels in the pack, tutorials included. */
  count: number;
  /** Optimal moves (exit included), inclusive. */
  band: readonly [number, number];
  mode: StartMode;
  /** Multiplier per catalogue tag; a type's weight is the product over its tags (default 1). */
  tagWeights: Readonly<Record<string, number>>;
  /** Per-type weights that replace the tag product (for mixed tiles such as reeds-pine). */
  typeWeights?: Readonly<Record<string, number>>;
  /** Types with any of these tags are never picked. */
  exclude: readonly string[];
  /** Tutorial predicates for the first slots (#28), in order. */
  tutorials: readonly string[];
  /** The seed the committed pack was generated with (recorded for rebuilding). */
  seed: number;
}

export const PACKS: Readonly<Record<string, PackConfig>> = {
  p1: {
    id: 'p1',
    name: 'Still Water',
    count: 20,
    band: [3, 10],
    mode: 'band',
    tagWeights: { low: 4, free: 2, pine: 1, birch: 0.5, scenery: 1 },
    typeWeights: { 'reeds-pine': 1 },
    exclude: ['high-overhang', 'low-overhang'],
    tutorials: ['tutorial-1', 'tutorial-2', 'tutorial-3', 'tutorial-4'],
    seed: 1,
  },
  p2: {
    id: 'p2',
    name: 'Pine Shore',
    count: 25,
    band: [8, 18],
    mode: 'band',
    tagWeights: { pine: 3, lean: 0.3, low: 1.5 },
    exclude: ['willow', 'low-overhang'],
    tutorials: [],
    seed: 1,
  },
};

/** Sampling weight of one catalogue type in a pack (0 = never). The boat is never sampled. */
export function typeWeight(pack: PackConfig, type: PieceType): number {
  if (type.kind !== 'obstacle') return 0;
  const tags = type.tags ?? [];
  if (tags.some((t) => pack.exclude.includes(t))) return 0;
  const fixed = pack.typeWeights?.[type.id];
  if (fixed !== undefined) return fixed;
  let w = 1;
  for (const t of tags) w *= pack.tagWeights[t] ?? 1;
  return w;
}

export function packConfig(id: string): PackConfig {
  const p = PACKS[id];
  if (!p) throw new Error(`unknown pack "${id}" (known: ${Object.keys(PACKS).join(', ')})`);
  return p;
}
