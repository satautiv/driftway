// fast-check generators for random valid layouts and random walks of legal moves (#21).
import fc from 'fast-check';
import { compileLevel, rotatedVoxels, type CompiledLevel } from '../../src/engine/compile';
import { apply, legalMoves } from '../../src/engine/moves';
import { cellX, cellY, GRID_SIZE, inGrid, spotIndex } from '../../src/engine/occupancy';
import type { BoardState, Level, Move, PieceType, Rotation, Side } from '../../src/engine/types';
import { DRAFT_CATALOGUE } from './catalogue';

const OBSTACLES = DRAFT_CATALOGUE.filter((t) => t.kind === 'obstacle');
const types = new Map(DRAFT_CATALOGUE.map((t) => [t.id, t]));
const ROTS: Rotation[] = [0, 90, 180, 270];

/** True if any two pieces share a voxel on layers 1–2 (margin included). */
export function hasStaticCollision(cl: CompiledLevel, state: BoardState): boolean {
  const grid = new Uint8Array(GRID_SIZE);
  for (let c = 0; c < 9; c++) {
    const p = state[c] ?? -1;
    if (p < 0) continue;
    for (const v of cl.pieces[p]?.voxels ?? []) {
      if (v.layer === 0) continue;
      const x = cellX(c) + v.dx;
      const y = cellY(c) + v.dy;
      if (!inGrid(x, y)) continue;
      const j = spotIndex(x, y, v.layer);
      if (grid[j] !== 0) return true;
      grid[j] = 1;
    }
  }
  return false;
}

function fits(
  grid: Uint8Array,
  type: PieceType,
  rot: Rotation,
  cell: number,
  write: boolean,
): boolean {
  const js: number[] = [];
  for (const v of rotatedVoxels(type, rot)) {
    if (v.layer === 0) continue;
    const x = cellX(cell) + v.dx;
    const y = cellY(cell) + v.dy;
    if (!inGrid(x, y)) continue;
    const j = spotIndex(x, y, v.layer);
    if (grid[j] !== 0) return false;
    js.push(j);
  }
  if (write) for (const j of js) grid[j] = 1;
  return true;
}

export interface RandomLevel {
  level: Level;
  cl: CompiledLevel;
}

/**
 * A random valid level: the sloop plus 7 random obstacle placements (any type and rotation),
 * a random empty cell and gate. Pieces that would collide at the start are swapped for open
 * water, so every sample is valid without filtering.
 */
export const levelArb: fc.Arbitrary<RandomLevel> = fc
  .record({
    empty: fc.integer({ min: 0, max: 8 }),
    boatSlot: fc.integer({ min: 0, max: 7 }),
    boatRot: fc.constantFrom(...ROTS),
    obstacles: fc.array(
      fc.record({ type: fc.constantFrom(...OBSTACLES), rot: fc.constantFrom(...ROTS) }),
      { minLength: 7, maxLength: 7 },
    ),
    side: fc.constantFrom<Side>('N', 'E', 'S', 'W'),
    index: fc.constantFrom<0 | 1 | 2>(0, 1, 2),
    dropLayers: fc.boolean(),
  })
  .map(({ empty, boatSlot, boatRot, obstacles, side, index, dropLayers }) => {
    const cells = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((c) => c !== empty);
    const boatCell = cells[boatSlot] ?? 0;
    const grid = new Uint8Array(GRID_SIZE);
    const sloop = types.get('sloop');
    const water = types.get('open-water');
    if (!sloop || !water) throw new Error('catalogue fixture is missing sloop/open-water');
    fits(grid, sloop, boatRot, boatCell, true);
    const pieces: Level['pieces'] = [{ type: 'sloop', rot: boatRot, cell: boatCell }];
    let i = 0;
    for (const cell of cells) {
      if (cell === boatCell) continue;
      const o = obstacles[i++] ?? { type: water, rot: 0 as Rotation };
      if (fits(grid, o.type, o.rot, cell, true)) pieces.push({ type: o.type.id, rot: o.rot, cell });
      else pieces.push({ type: 'open-water', rot: 0, cell });
    }
    const level: Level = { id: 'random', pack: 'test', pieces, gate: { side, index }, optimal: 1 };
    return { level, cl: compileLevel(level, DRAFT_CATALOGUE, { dropLayers }) };
  });

export interface Walk extends RandomLevel {
  /** Start state plus the state after each step. */
  states: BoardState[];
  moves: Move[];
}

/** A random level and a random walk of legal slides (up to `maxSteps`) from its start. */
export function walkArb(maxSteps: number): fc.Arbitrary<Walk> {
  return fc.tuple(levelArb, fc.array(fc.nat(), { maxLength: maxSteps })).map(([rl, picks]) => {
    let s = rl.cl.start;
    const states = [s];
    const moves: Move[] = [];
    for (const pick of picks) {
      const legal = legalMoves(rl.cl, s).filter((m) => m.kind === 'slide');
      if (legal.length === 0) break;
      const m = legal[pick % legal.length];
      if (!m) break;
      s = apply(rl.cl, s, m);
      states.push(s);
      moves.push(m);
    }
    return { ...rl, states, moves };
  });
}
