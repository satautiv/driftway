// Tiny DSL for hand-made test boards.
//
//   const b = board({ 4: 'sloop', 1: ['pine-ne-lean', 90], 3: custom('2,0,2') }, { empty: 0, gate: 'N1' });
//
// Cells not listed are filled with open water, except `empty`. A cell value is a catalogue
// type id, a [type id, rotation] pair, or a custom piece from `custom("dx,dy,layer …")`.
import { compileLevel, type CompileOptions, type CompiledLevel } from '../../src/engine/compile';
import type { BoardState, Level, PieceType, Rotation, Side } from '../../src/engine/types';
import { DRAFT_CATALOGUE, vox } from './catalogue';

export type CellSpec = string | readonly [string, Rotation] | PieceType;

let customCount = 0;
/** A one-off obstacle with the given voxels ("dx,dy,layer" triples). */
export function custom(voxels: string, id = `custom-${String(++customCount)}`): PieceType {
  return { id, kind: 'obstacle', voxels: vox(voxels), props: [] };
}

export interface BoardOptions extends CompileOptions {
  /** The empty cell. Defaults to the only cell not listed when 8 cells are given. */
  empty?: number;
  /** Gate as side + index, e.g. 'N1'. Default 'N1'. */
  gate?: `${Side}${0 | 1 | 2}`;
}

export interface TestBoard {
  level: Level;
  catalogue: PieceType[];
  cl: CompiledLevel;
  state: BoardState;
  /** Piece index in `cell`, or throws. */
  at: (cell: number) => number;
}

export function boardLevel(
  cells: Readonly<Record<number, CellSpec>>,
  opts: BoardOptions = {},
): { level: Level; catalogue: PieceType[] } {
  const listed = Object.keys(cells).map(Number);
  const empty =
    opts.empty ??
    (() => {
      const free = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((c) => !listed.includes(c));
      if (free.length !== 1 || free[0] === undefined)
        throw new Error('board: say which cell is empty');
      return free[0];
    })();
  if (listed.includes(empty))
    throw new Error(`board: cell ${String(empty)} is both listed and empty`);

  const catalogue = [...DRAFT_CATALOGUE];
  const pieces: Level['pieces'] = [];
  for (let cell = 0; cell < 9; cell++) {
    if (cell === empty) continue;
    const spec: CellSpec = cells[cell] ?? 'open-water';
    if (typeof spec === 'string') pieces.push({ type: spec, rot: 0, cell });
    else if ('id' in spec) {
      catalogue.push(spec);
      pieces.push({ type: spec.id, rot: 0, cell });
    } else pieces.push({ type: spec[0], rot: spec[1], cell });
  }
  const gate = opts.gate ?? 'N1';
  const level: Level = {
    id: 'test',
    pack: 'test',
    pieces,
    gate: { side: gate[0] as Side, index: Number(gate[1]) as 0 | 1 | 2 },
    optimal: 1,
  };
  return { level, catalogue };
}

export function board(
  cells: Readonly<Record<number, CellSpec>>,
  opts: BoardOptions = {},
): TestBoard {
  const { level, catalogue } = boardLevel(cells, opts);
  const cl = compileLevel(level, catalogue, opts);
  const state = cl.start.slice();
  return {
    level,
    catalogue,
    cl,
    state,
    at: (cell) => {
      const p = state[cell];
      if (p === undefined || p < 0) throw new Error(`no piece in cell ${String(cell)}`);
      return p;
    },
  };
}
