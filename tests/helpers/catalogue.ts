// Test catalogue: the real one from src/data/pieces.json plus test-only pieces.
// Voxel shorthand: "dx,dy,layer" triples separated by spaces.
import piecesJson from '../../src/data/pieces.json';
import { loadCatalogue, loadLevel } from '../../src/engine/load';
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

/**
 * The shipped catalogue (`src/data/pieces.json`, #24) plus 2 test-only corner-overhang
 * pieces (allowed by #1 item 2, unused in v1). The name is kept from M1, when this was the
 * PLAN §2.3 draft.
 */
export const DRAFT_CATALOGUE: PieceType[] = [
  ...loadCatalogue(piecesJson),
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
