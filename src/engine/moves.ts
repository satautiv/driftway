// Moves (SPEC → Moves, Winning; Engine → legalMoves/apply).
import { slideOnGrid } from './collision';
import type { CompiledLevel } from './compile';
import { buildOccupancy, GRID_SIZE } from './occupancy';
import { DIRS, OPPOSITE, type BoardState, type Dir, type Move, type SlideResult } from './types';

export type Collision = Extract<SlideResult, { ok: false }>;

const scratch = new Uint8Array(GRID_SIZE);

/** The empty cell, or −1 if there is none (never for a valid state). */
export function emptyCell(state: BoardState): number {
  for (let c = 0; c < 9; c++) if (state[c] === -1) return c;
  return -1;
}

/** The cell next to `cell` toward `dir`, or −1 past the board edge. */
export function neighbour(cell: number, dir: Dir): number {
  const col = cell % 3;
  const row = (cell / 3) | 0;
  switch (dir) {
    case 'N':
      return row > 0 ? cell - 3 : -1;
    case 'S':
      return row < 2 ? cell + 3 : -1;
    case 'W':
      return col > 0 ? cell - 1 : -1;
    case 'E':
      return col < 2 ? cell + 1 : -1;
  }
}

/** The move that undoes `move` (exit has none). */
export function reverseMove(
  move: Extract<Move, { kind: 'slide' }>,
): Extract<Move, { kind: 'slide' }> {
  const to = neighbour(move.cell, move.dir);
  if (to < 0) throw new RangeError('slide leaves the board');
  return { kind: 'slide', cell: to, dir: OPPOSITE[move.dir] };
}

/**
 * Moves worth testing: each piece orthogonally next to the empty cell (≤ 4), sliding into
 * it, plus the exit when the boat sits in the gate cell. Not yet collision-checked.
 */
export function candidateMoves(cl: CompiledLevel, state: BoardState): Move[] {
  const out: Move[] = [];
  const e = emptyCell(state);
  if (e >= 0) {
    for (const dir of DIRS) {
      const from = neighbour(e, OPPOSITE[dir]);
      if (from >= 0) out.push({ kind: 'slide', cell: from, dir });
    }
  }
  if (state[cl.gateCell] === cl.boat) out.push({ kind: 'exit' });
  return out;
}

/** True if `move` is one of `candidateMoves` (shape only, no collision test). */
export function isCandidate(cl: CompiledLevel, state: BoardState, move: Move): boolean {
  if (move.kind === 'exit') return state[cl.gateCell] === cl.boat;
  const to = neighbour(move.cell, move.dir);
  return to >= 0 && state[to] === -1 && (state[move.cell] ?? -1) >= 0;
}

function test(cl: CompiledLevel, state: BoardState, grid: Uint8Array, move: Move): SlideResult {
  if (move.kind === 'exit') return slideOnGrid(cl, grid, cl.boat, cl.gateCell, cl.gateDir);
  return slideOnGrid(cl, grid, state[move.cell] ?? -1, move.cell, move.dir);
}

/** Candidates that pass the swept collision test. */
export function legalMoves(cl: CompiledLevel, state: BoardState): Move[] {
  const grid = buildOccupancy(cl, state, scratch);
  return candidateMoves(cl, state).filter((m) => test(cl, state, grid, m).ok);
}

/** The boat is in the gate cell and its exit slide passes the swept test (margin included). */
export function isExitLegal(cl: CompiledLevel, state: BoardState): boolean {
  if (state[cl.gateCell] !== cl.boat) return false;
  return test(cl, state, buildOccupancy(cl, state, scratch), { kind: 'exit' }).ok;
}

/**
 * Apply a move and return a **new** state; the input is never changed. An exit returns an
 * unchanged copy and the caller treats it as won. Throws if `move` isn't a candidate.
 * Does not run the collision test: check with `legalMoves`/`tryMove` first.
 */
export function apply(cl: CompiledLevel, state: BoardState, move: Move): BoardState {
  if (!isCandidate(cl, state, move))
    throw new RangeError(`not a candidate move: ${JSON.stringify(move)}`);
  const next = state.slice();
  if (move.kind === 'slide') {
    next[neighbour(move.cell, move.dir)] = state[move.cell] ?? -1;
    next[move.cell] = -1;
  }
  return next;
}

export type TryResult =
  | { ok: true; next: BoardState; won: boolean }
  /** `collision` is null when the move isn't a candidate at all. */
  | { ok: false; collision: Collision | null };

/** Collision-checked `apply`, for the controller. */
export function tryMove(cl: CompiledLevel, state: BoardState, move: Move): TryResult {
  if (!isCandidate(cl, state, move)) return { ok: false, collision: null };
  const r = test(cl, state, buildOccupancy(cl, state, scratch), move);
  if (!r.ok) return { ok: false, collision: r };
  return { ok: true, next: apply(cl, state, move), won: move.kind === 'exit' };
}

/**
 * Map a UI intent ("push the piece in `cell` toward `dir`") to a move: the exit when it is
 * the boat in the gate cell pushed toward the gate, a slide when `dir` leads to the empty
 * cell, otherwise null. Not collision-checked.
 */
export function moveFromCellDir(
  cl: CompiledLevel,
  state: BoardState,
  cell: number,
  dir: Dir,
): Move | null {
  const p = state[cell] ?? -1;
  if (p < 0) return null;
  if (p === cl.boat && cell === cl.gateCell && dir === cl.gateDir) return { kind: 'exit' };
  const to = neighbour(cell, dir);
  return to >= 0 && state[to] === -1 ? { kind: 'slide', cell, dir } : null;
}
