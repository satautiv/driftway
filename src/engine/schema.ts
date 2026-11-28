// Runtime shape checks for catalogue and level JSON (SPEC → Data model).
// Shape only: integer ranges, enums, counts. Semantic rules live in validate.ts.
// zod/mini keeps the bundle small (PLAN §3.9).
import * as z from 'zod/mini';
import type { Level, PieceType } from './types';

const intIn = (min: number, max: number, what: string) =>
  z
    .int({ error: `${what} must be an integer` })
    .check(
      z.gte(min, { error: `${what} must be ≥ ${String(min)}` }),
      z.lte(max, { error: `${what} must be ≤ ${String(max)}` }),
    );

export const LayerSchema = z.literal([0, 1, 2], { error: 'layer must be 0, 1 or 2' });

export const VoxelSchema = z.object({
  dx: intIn(-1, 3, 'dx'),
  dy: intIn(-1, 3, 'dy'),
  layer: LayerSchema,
});

export const PropPlacementSchema = z.object({
  model: z.enum(
    ['pine', 'willow', 'birch', 'rock-s', 'rock-l', 'reeds', 'log', 'jetty', 'lily', 'sloop'],
    { error: 'unknown prop model' },
  ),
  dx: z.number(),
  dy: z.number(),
  rot: z.optional(z.number()),
  scale: z.optional(z.number()),
});

export const PieceTypeSchema = z.object({
  id: z.string().check(z.minLength(1, { error: 'id must not be empty' })),
  kind: z.enum(['boat', 'obstacle'], { error: "kind must be 'boat' or 'obstacle'" }),
  voxels: z.array(VoxelSchema),
  props: z.array(PropPlacementSchema),
  tags: z.optional(z.array(z.string())),
});

export const CatalogueSchema = z.array(PieceTypeSchema);

export const PiecePlacementSchema = z.object({
  type: z.string().check(z.minLength(1, { error: 'type must not be empty' })),
  rot: z.literal([0, 90, 180, 270], { error: 'rot must be 0, 90, 180 or 270' }),
  cell: intIn(0, 8, 'cell'),
});

export const LevelSchema = z.object({
  id: z.string().check(z.minLength(1, { error: 'id must not be empty' })),
  pack: z.string().check(z.minLength(1, { error: 'pack must not be empty' })),
  pieces: z
    .array(PiecePlacementSchema)
    .check(z.length(8, { error: 'a level needs exactly 8 pieces' })),
  gate: z.object({
    side: z.enum(['N', 'E', 'S', 'W'], { error: 'gate side must be N, E, S or W' }),
    index: z.literal([0, 1, 2], { error: 'gate index must be 0, 1 or 2' }),
  }),
  optimal: z.int({ error: 'optimal must be an integer' }).check(z.gte(1)),
  seed: z.optional(z.int({ error: 'seed must be an integer' })),
  grade: z.optional(z.number()),
  trap: z.optional(z.number().check(z.gte(0), z.lte(1))),
  tutorial: z.optional(
    z.object({
      step: z.literal([1, 2, 3, 4], { error: 'tutorial step must be 1–4' }),
      bump: z.optional(
        z.object({ cell: intIn(0, 8, 'bump cell'), dir: z.enum(['N', 'E', 'S', 'W']) }),
      ),
    }),
  ),
});

/** A pack file (`src/data/levels/<pack>.json`) is a plain array of levels. */
export const PackSchema = z.array(LevelSchema);

// Compile-time proof that the schemas produce exactly the SPEC types.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
/** Drops `| undefined` from optional fields at every depth (zod's optional() adds it). */
type Strip<T> = T extends object ? { [K in keyof T]: Strip<Exclude<T[K], undefined>> } : T;
export type SchemaMatchesSpec = [
  Same<Strip<z.infer<typeof LevelSchema>>, Strip<Level>>,
  Same<Strip<Omit<z.infer<typeof PieceTypeSchema>, 'props'>>, Strip<Omit<PieceType, 'props'>>>,
] extends [true, true]
  ? true
  : never;
