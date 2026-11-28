// Tutorial predicates for p1-01…p1-04 (#28, PLAN §2.5). The generator searches ordinary
// random layouts for a start state that satisfies one, so tutorials still come from the
// generator. Each predicate lists the optimal values it accepts, most wanted first.
import {
  apply,
  cellX,
  cellY,
  DIR_VEC,
  emptyCell,
  isOverhang,
  neighbour,
  tryMove,
  type BoardState,
  type CompiledLevel,
  type Move,
  type PieceType,
  type TutorialInfo,
} from '../engine';

export interface TutorialContext {
  cl: CompiledLevel;
  /** Catalogue types by id (for tags). */
  types: ReadonlyMap<string, PieceType>;
  start: BoardState;
  /** An optimal solution from `start`, exit included. */
  path: readonly Move[];
}

export interface TutorialSpec {
  step: TutorialInfo['step'];
  /** Accepted optimal values, in order of preference. */
  optimal: readonly number[];
  /** The tutorial info to store when `ctx` qualifies, or null. */
  test: (ctx: TutorialContext) => TutorialInfo | null;
}

const manhattan = (a: number, b: number) =>
  Math.abs((a % 3) - (b % 3)) + Math.abs(Math.floor(a / 3) - Math.floor(b / 3));

function hasLayer(cl: CompiledLevel, p: number, layer: 1 | 2): boolean {
  return cl.pieces[p]?.voxels.some((v) => v.layer === layer) ?? false;
}

/** Obstacles with anything on layer 2 (a tall tree, a canopy). */
function tallCount(cl: CompiledLevel, state: BoardState): number {
  let n = 0;
  for (let c = 0; c < 9; c++) {
    const p = state[c] ?? -1;
    if (p >= 0 && p !== cl.boat && hasLayer(cl, p, 2)) n++;
  }
  return n;
}

/** Boom overhang spots of the boat in `state` (layer-2 boat voxels outside its cell). */
function boomSpots(cl: CompiledLevel, state: BoardState): Set<string> {
  const c = state.indexOf(cl.boat);
  const out = new Set<string>();
  for (const v of cl.pieces[cl.boat]?.voxels ?? []) {
    if (v.layer === 2 && isOverhang(v.dx, v.dy)) {
      out.add(`${String(cellX(c) + v.dx)},${String(cellY(c) + v.dy)}`);
    }
  }
  return out;
}

/** True if a low-only tile's slide passes under the boom (its low voxels cross a boom spot). */
function passesUnderBoom(cl: CompiledLevel, state: BoardState, m: Move): boolean {
  if (m.kind !== 'slide') return false;
  const p = state[m.cell] ?? -1;
  if (p < 0 || p === cl.boat || hasLayer(cl, p, 2) || !hasLayer(cl, p, 1)) return false;
  const boom = boomSpots(cl, state);
  const { dx, dy } = DIR_VEC[m.dir];
  for (const v of cl.pieces[p]?.voxels ?? []) {
    if (v.layer !== 1) continue;
    for (let k = 1; k <= 3; k++) {
      const x = cellX(m.cell) + v.dx + k * dx;
      const y = cellY(m.cell) + v.dy + k * dy;
      if (boom.has(`${String(x)},${String(y)}`)) return true;
    }
  }
  return false;
}

export const TUTORIALS: Readonly<Record<string, TutorialSpec>> = {
  /** One slide, then the exit: the boat sits next to the gate cell. A calm, mostly low board. */
  'tutorial-1': {
    step: 1,
    optimal: [2],
    test: ({ cl, start, path }) => {
      // The boat slides into the gate cell and leaves the same way: two swipes in a line.
      const first = path[0];
      if (first?.kind !== 'slide' || start[first.cell] !== cl.boat) return null;
      if (first.dir !== cl.gateDir) return null;
      return tallCount(cl, start) <= 1 ? { step: 1 } : null;
    },
  },
  /** A tile sits in the gate cell, so the gap has to be used to move it away. */
  'tutorial-2': {
    step: 2,
    optimal: [4, 5, 3],
    test: ({ cl, start }) => {
      const g = start[cl.gateCell] ?? -1;
      return g >= 0 && g !== cl.boat && tallCount(cl, start) <= 2 ? { step: 2 } : null;
    },
  },
  /** The solution slides a low-only tile under the boom ("Low rocks pass under the boom"). */
  'tutorial-3': {
    step: 3,
    optimal: [5, 6, 4],
    test: ({ cl, start, path }) => {
      let s = start;
      for (const m of path) {
        if (m.kind === 'exit') break;
        if (passesUnderBoom(cl, s, m)) return { step: 3 };
        s = apply(cl, s, m);
      }
      return null;
    },
  },
  /**
   * A tall tile beside the boat blocks the obvious first move: the boat sliding into the gap
   * when the gap is closer to the gate. The bump is a layer-2 hit on that tall tile.
   */
  'tutorial-4': {
    step: 4,
    optimal: [7, 8, 6],
    test: ({ cl, start, types }) => {
      const e = emptyCell(start);
      const b = start.indexOf(cl.boat);
      if (manhattan(e, cl.gateCell) >= manhattan(b, cl.gateCell)) return null;
      const dir = (['N', 'E', 'S', 'W'] as const).find((d) => neighbour(b, d) === e);
      if (!dir) return null;
      const r = tryMove(cl, start, { kind: 'slide', cell: b, dir });
      if (r.ok || r.collision?.voxel.layer !== 2) return null;
      const other = cl.pieces[r.collision.otherPiece];
      const tags = (other && types.get(other.typeId)?.tags) ?? [];
      return tags.includes('tall') ? { step: 4, bump: { cell: b, dir } } : null;
    },
  },
};

export function tutorialSpec(name: string): TutorialSpec {
  const t = TUTORIALS[name];
  if (!t)
    throw new Error(`unknown predicate "${name}" (known: ${Object.keys(TUTORIALS).join(', ')})`);
  return t;
}
