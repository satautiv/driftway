// Draft catalogue from PLAN §2.3, used as a test fixture until #24 ships src/data/pieces.json.
// Voxel shorthand: "dx,dy,layer" triples separated by spaces.
import { loadLevel } from '../../src/engine/load';
import type { Level, PieceType, Voxel } from '../../src/engine/types';

export function vox(spec: string): Voxel[] {
  const s = spec.trim();
  if (s === '') return [];
  return s.split(/\s+/).map((t) => {
    const [dx, dy, layer] = t.split(',').map(Number);
    if (dx === undefined || dy === undefined || (layer !== 0 && layer !== 1 && layer !== 2)) {
      throw new Error(`bad voxel "${t}"`);
    }
    return { dx, dy, layer };
  });
}

function piece(id: string, l1: string, l2: string, kind: PieceType['kind'] = 'obstacle') {
  const voxels = [
    ...vox(l1.replace(/(-?\d+,-?\d+)/g, '$1,1')),
    ...vox(l2.replace(/(-?\d+,-?\d+)/g, '$1,2')),
  ];
  return { id, kind, voxels, props: [] } satisfies PieceType;
}

/** id, L1 cells, L2 cells ("dx,dy" pairs). */
export const DRAFT_CATALOGUE: PieceType[] = [
  piece('sloop', '1,0 1,1 1,2', '1,1 -1,1 0,1 2,1 3,1', 'boat'),
  piece('open-water', '', ''),
  piece('rock-pair', '0,0 1,0', ''),
  piece('reeds-edge', '0,0 0,1 0,2', ''),
  piece('log-diag', '0,0 1,1 2,2', ''),
  piece('birch-centre', '1,1', '1,1'),
  piece('pine-corner', '2,0', '2,0'),
  piece('pine-edge', '1,0', '1,0'),
  piece('birch-row', '0,2 1,2 2,2', '0,2 1,2 2,2'),
  piece('reeds-pine', '0,2 1,2 2,2', '2,2'),
  piece('pine-ne-lean', '2,0', '2,0 1,0 3,0'),
  piece('willow-lean-e', '2,1', '1,1 2,0 2,1 2,2 3,1'),
  piece('willow-lean-corner', '2,2', '1,2 2,1 2,2 3,2 2,3'),
  piece('willow-arch', '0,1', '0,0 0,1 0,2 -1,1'),
  piece('branch-over', '0,1', '0,1 1,1 2,1 3,1'),
  piece('birch-split', '0,1 2,1', '0,1 2,1 -1,1 3,1'),
  piece('log-end', '0,1 1,1 2,1 3,1', ''),
  piece('jetty-plank', '1,0 1,1 1,2 1,3', ''),
  piece('fallen-pine', '-1,0 0,0 1,0 2,0', '2,0'),
  // Test-only extras: corner overhangs on both layers (allowed by #1 item 2, unused in v1).
  piece('test-corner-high', '0,0', '0,0 -1,-1'),
  piece('test-corner-low', '2,2 3,3', '2,2'),
];

export const byId = (id: string): PieceType => {
  const p = DRAFT_CATALOGUE.find((t) => t.id === id);
  if (!p) throw new Error(`no piece ${id}`);
  return p;
};

/** The example level from SPEC → Data model (raw JSON shape). */
export const SPEC_LEVEL = {
  id: 'p1-07',
  pack: 'p1',
  pieces: [
    { type: 'sloop', rot: 0, cell: 7 },
    { type: 'pine-ne-lean', rot: 90, cell: 0 },
    { type: 'rock-pair', rot: 0, cell: 1 },
    { type: 'open-water', rot: 0, cell: 2 },
    { type: 'reeds-edge', rot: 180, cell: 3 },
    { type: 'willow-lean-e', rot: 0, cell: 5 },
    { type: 'log-diag', rot: 270, cell: 6 },
    { type: 'birch-centre', rot: 0, cell: 8 },
  ],
  gate: { side: 'N', index: 1 },
  optimal: 14,
  seed: 99173,
};

/** SPEC_LEVEL parsed, with the draft catalogue. */
export function loadSpecLevel(): { level: Level; catalogue: PieceType[] } {
  return { level: loadLevel(structuredClone(SPEC_LEVEL)), catalogue: DRAFT_CATALOGUE };
}
