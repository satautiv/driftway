// Worst-case solver fixture (#22): 8 distinct classes that never block each other, so the
// component is every reachable 8-puzzle arrangement, 9!/2 = 181,440 states.
import { compileLevel, type CompiledLevel } from '../../src/engine/compile';
import type { Level, PieceType } from '../../src/engine/types';
import { DRAFT_CATALOGUE } from './catalogue';
import { custom } from './board';

// Layer-2 voxels in the middle column only (dx = 1, off-centre) never meet the boom, and a
// level without low overhangs never checks layer 1. strictClasses keeps every type distinct,
// and the voxels still give the sweep test realistic work.
const SHAPES = [
  '1,0,2',
  '1,2,2',
  '1,0,2 1,2,2',
  '0,0,1 1,0,2',
  '2,2,1 1,2,2',
  '0,1,1',
  '2,0,1 0,2,1',
];

export function worstCase(): CompiledLevel {
  const extras: PieceType[] = SHAPES.map((v, i) => custom(v, `worst-${String(i)}`));
  const level: Level = {
    id: 'worst',
    pack: 'test',
    pieces: [
      { type: 'sloop', rot: 0, cell: 4 },
      ...extras.map((t, i) => ({ type: t.id, rot: 0 as const, cell: i < 4 ? i : i + 1 })),
    ],
    gate: { side: 'N', index: 1 },
    optimal: 1,
  };
  return compileLevel(level, [...DRAFT_CATALOGUE, ...extras], { strictClasses: true });
}
