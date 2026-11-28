// Generator steps 1–3 (SPEC → Level generator, #25): sample a layout, reject bad ones, solve.
import {
  compileLevel,
  isExitLegal,
  legalMoves,
  mulberry32,
  pickWeighted,
  randInt,
  validateLevel,
  type Catalogue,
  type CompiledLevel,
  type Level,
  type PieceType,
  type Rng,
  type Rotation,
  type Side,
} from '../engine';
import { typeWeight, type PackConfig } from './packs';

const ROTS: readonly Rotation[] = [0, 90, 180, 270];
const SIDES: readonly Side[] = ['N', 'E', 'S', 'W'];

export type RejectReason =
  'collision' | 'exit-at-start' | 'stuck' | 'unsolvable' | 'band' | 'tutorial' | 'duplicate';

export interface Layout {
  level: Level;
  cl: CompiledLevel;
  /** The PRNG after sampling, for later seeded choices (tie-breaks). */
  rng: Rng;
}

/**
 * Step 1: a random layout from `seed`. 7 obstacle types by the pack's weights (with
 * replacement), random rotations, a random empty cell, the boat in a random remaining cell,
 * and a random gate. Draw order is fixed, so the seed alone rebuilds the layout.
 */
export function sampleLevel(pack: PackConfig, catalogue: Catalogue, seed: number): Level {
  const rng = mulberry32(seed);
  return sampleWith(pack, catalogue, seed, rng);
}

function sampleWith(pack: PackConfig, catalogue: Catalogue, seed: number, rng: Rng): Level {
  const obstacles = catalogue.filter((t) => typeWeight(pack, t) > 0);
  const weights = obstacles.map((t) => typeWeight(pack, t));
  const boat = catalogue.find((t) => t.kind === 'boat');
  if (!boat || obstacles.length === 0) throw new Error(`pack ${pack.id}: nothing to sample`);

  const empty = randInt(rng, 9);
  const cells = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((c) => c !== empty);
  const boatCell = cells.splice(randInt(rng, 8), 1)[0] ?? 0;
  const pieces: Level['pieces'] = [
    { type: boat.id, rot: ROTS[randInt(rng, 4)] ?? 0, cell: boatCell },
  ];
  for (const cell of cells) {
    const t: PieceType = pickWeighted(rng, obstacles, weights);
    pieces.push({ type: t.id, rot: ROTS[randInt(rng, 4)] ?? 0, cell });
  }
  const side = SIDES[randInt(rng, 4)] ?? 'N';
  const index = randInt(rng, 3) as 0 | 1 | 2;
  return {
    id: `${pack.id}-seed-${String(seed)}`,
    pack: pack.id,
    pieces,
    gate: { side, index },
    optimal: 1,
    seed,
  };
}

/**
 * Steps 1–2: the layout for `seed`, or why it is rejected. Rejected: a collision at the
 * start, a boat that can exit in 1 move, or an empty cell with nothing that can slide into it.
 * Solvability (step 3) is checked by the caller, which needs the full analysis anyway.
 */
export function sampleLayout(
  pack: PackConfig,
  catalogue: Catalogue,
  seed: number,
): Layout | { reject: RejectReason } {
  const rng = mulberry32(seed);
  const level = sampleWith(pack, catalogue, seed, rng);
  return checkLayout(level, catalogue, rng);
}

/** The step-2 rejection rules for one level. */
export function checkLayout(
  level: Level,
  catalogue: Catalogue,
  rng: Rng = mulberry32(level.seed ?? 0),
): Layout | { reject: RejectReason } {
  if (validateLevel(level, catalogue).length > 0) return { reject: 'collision' };
  const cl = compileLevel(level, catalogue);
  if (isExitLegal(cl, cl.start)) return { reject: 'exit-at-start' };
  if (!legalMoves(cl, cl.start).some((m) => m.kind === 'slide')) return { reject: 'stuck' };
  return { level, cl, rng };
}
