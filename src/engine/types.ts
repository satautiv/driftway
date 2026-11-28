// Data model from SPEC → Data model, plus the engine's move and collision types (PLAN §3.2).

export type Layer = 0 | 1 | 2;
/** Relative to the cell's top-left spot. Overhangs use −1 or 3 (layers 1–2 only). */
export interface Voxel {
  dx: number;
  dy: number;
  layer: Layer;
}
/** Clockwise. */
export type Rotation = 0 | 90 | 180 | 270;
export type Side = 'N' | 'E' | 'S' | 'W';

/** A reusable tile design from the catalogue (art + collision). */
export interface PieceType {
  /** 'pine-corner', 'rock-pair', 'willow-lean-e', 'sloop' */
  id: string;
  kind: 'boat' | 'obstacle';
  /** Collision shape at rotation 0. */
  voxels: Voxel[];
  /** Visual objects; not used by the engine. */
  props: PropPlacement[];
  /**
   * Theme tags for the generator's pack weighting (`low`, `pine`, `lean`, `low-overhang`, …).
   * Optional extension of the SPEC shape (#24); the engine ignores it.
   */
  tags?: string[];
}

export type PropModel =
  'pine' | 'willow' | 'birch' | 'rock-s' | 'rock-l' | 'reeds' | 'log' | 'jetty' | 'lily' | 'sloop';

export interface PropPlacement {
  model: PropModel;
  /** In spots, may be fractional for looks. */
  dx: number;
  dy: number;
  /** Degrees, visual only. */
  rot?: number;
  scale?: number;
}

/** One piece placed in a level. `cell` = row·3 + col. */
export interface PiecePlacement {
  type: string;
  rot: Rotation;
  cell: number;
}

export interface Level {
  /** 'p1-07' */
  id: string;
  /** 'p1' */
  pack: string;
  /** Exactly 8, exactly one of kind 'boat'. */
  pieces: PiecePlacement[];
  /** N/S index = column (0 = west), E/W index = row (0 = north). #1 item 11. */
  gate: { side: Side; index: 0 | 1 | 2 };
  /** Min moves incl. exit; written by the solver. */
  optimal: number;
  /** Generator seed, for reproducibility. */
  seed?: number;
  /** Generator grade: optimal + 10 × trap (#1 item 5). Optional extension, for review tools. */
  grade?: number;
  /** Generator trap score, 0…1 (#1 item 5). Optional extension. */
  trap?: number;
  /** Tutorial step for p1-01…p1-04 (#28), read by the tips system. Optional extension. */
  tutorial?: TutorialInfo;
}

export interface TutorialInfo {
  step: 1 | 2 | 3 | 4;
  /** The first move the tip points at, which bumps (step 4). */
  bump?: { cell: number; dir: Dir };
}

/** Runtime state: which piece index sits in each cell, −1 = empty. Length 9. */
export type BoardState = Int8Array;

/** Slide direction. Same letters as `Side`. */
export type Dir = 'N' | 'E' | 'S' | 'W';

/** Unit step per direction in spot coordinates (y grows southward). */
export const DIR_VEC: Readonly<Record<Dir, Readonly<{ dx: number; dy: number }>>> = Object.freeze({
  N: Object.freeze({ dx: 0, dy: -1 }),
  E: Object.freeze({ dx: 1, dy: 0 }),
  S: Object.freeze({ dx: 0, dy: 1 }),
  W: Object.freeze({ dx: -1, dy: 0 }),
});

export const DIRS: readonly Dir[] = Object.freeze(['N', 'E', 'S', 'W'] as const);

export const OPPOSITE: Readonly<Record<Dir, Dir>> = Object.freeze({
  N: 'S',
  E: 'W',
  S: 'N',
  W: 'E',
});

/** `cell` is the cell of the piece that moves. */
export type Move = { kind: 'slide'; cell: number; dir: Dir } | { kind: 'exit' };

/** Absolute spot on the board, −1…9 including the 1-spot margin. */
export interface Spot {
  x: number;
  y: number;
  layer: Layer;
}

export type SlideResult =
  | { ok: true }
  | {
      ok: false;
      /** Offset (in spots) at which the first hit happened. */
      k: 1 | 2 | 3;
      /** The occupied spot the moving piece ran into. */
      voxel: Spot;
      /** Index of the piece that holds that spot. */
      otherPiece: number;
    };
