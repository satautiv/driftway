// Near-duplicate detection (SPEC → Level generator step 6, #26).
//
// Two levels are near-duplicates if they use the same multiset of piece types, or if one is
// the other mirrored, transposed or rotated (any of the 8 symmetries of the square, with the
// gate mapped too). The symmetric check compares collision shapes, not type ids: it maps
// every piece's class voxels (layers 1–2 minus the centre, minus layers with no overhang)
// through the symmetry, so a mirrored tile that matches another type still counts.
import {
  cellX,
  cellY,
  compileLevel,
  DIR_VEC,
  type Catalogue,
  type CompiledLevel,
  type Dir,
  type Level,
} from '../engine';

type Sym = (x: number, y: number) => readonly [number, number];

/** The 8 symmetries of the 9×9 spot board, on spot coordinates (works for −1…9 too). */
export const SYMMETRIES: readonly Sym[] = [
  (x, y) => [x, y],
  (x, y) => [8 - y, x],
  (x, y) => [8 - x, 8 - y],
  (x, y) => [y, 8 - x],
  (x, y) => [8 - x, y],
  (x, y) => [x, 8 - y],
  (x, y) => [y, x],
  (x, y) => [8 - y, 8 - x],
];

const DIR_OF: Readonly<Record<string, Dir>> = { '0,-1': 'N', '1,0': 'E', '0,1': 'S', '-1,0': 'W' };

function boardSignature(cl: CompiledLevel, state: Int8Array, sym: Sym): string {
  const parts: string[] = [];
  for (let c = 0; c < 9; c++) {
    const p = state[c] ?? -1;
    if (p < 0) continue;
    const piece = cl.pieces[p];
    if (!piece) continue;
    const [cx, cy] = sym(cellX(c) + 1, cellY(c) + 1);
    const nc = ((cy - 1) / 3) * 3 + (cx - 1) / 3;
    const vox: string[] = [];
    for (let i = 0; i < piece.fast.length; i += 3) {
      const [x, y] = sym(cellX(c) + (piece.fast[i] ?? 0), cellY(c) + (piece.fast[i + 1] ?? 0));
      vox.push(`${String(piece.fast[i + 2])}:${String(x - cx + 1)},${String(y - cy + 1)}`);
    }
    parts[nc] = `${piece.kind === 'boat' ? 'B' : ''}${vox.sort().join(' ')}`;
  }
  // The gate as its cell plus the exit direction, both mapped.
  const g = cl.gateCell;
  const [gx, gy] = sym(cellX(g) + 1, cellY(g) + 1);
  const v = DIR_VEC[cl.gateDir];
  const [ox, oy] = sym(0, 0);
  const [vx, vy] = sym(v.dx, v.dy);
  const dir = DIR_OF[`${String(vx - ox)},${String(vy - oy)}`] ?? '?';
  const gc = ((gy - 1) / 3) * 3 + (gx - 1) / 3;
  return `${Array.from({ length: 9 }, (_, i) => parts[i] ?? '.').join('|')}#${String(gc)}${dir}`;
}

/** The smallest signature over all 8 symmetries: equal for mirrored or rotated copies. */
export function canonicalSignature(cl: CompiledLevel, state: Int8Array = cl.start): string {
  let best = '';
  for (const sym of SYMMETRIES) {
    const s = boardSignature(cl, state, sym);
    if (best === '' || s < best) best = s;
  }
  return best;
}

/** Sorted piece types: equal for levels built from the same tiles. */
export function typeMultiset(level: Level): string {
  return level.pieces
    .map((p) => p.type)
    .sort()
    .join(',');
}

/** Both keys for a level: its type multiset and its symmetric shape signature. */
export function duplicateKeys(
  level: Level,
  catalogue: Catalogue,
): { types: string; shape: string } {
  return { types: typeMultiset(level), shape: canonicalSignature(compileLevel(level, catalogue)) };
}

/** Remembers accepted levels and flags near-duplicates of them. */
export class DuplicateFilter {
  private readonly types = new Set<string>();
  private readonly shapes = new Set<string>();

  /** Why `level` duplicates an accepted one, or null. */
  check(level: Level, catalogue: Catalogue): 'types' | 'mirror' | null {
    const k = duplicateKeys(level, catalogue);
    if (this.types.has(k.types)) return 'types';
    if (this.shapes.has(k.shape)) return 'mirror';
    return null;
  }

  /** True if `a` and `b` are near-duplicates of each other. */
  sameAs(a: Level, b: Level, catalogue: Catalogue): boolean {
    const ka = duplicateKeys(a, catalogue);
    const kb = duplicateKeys(b, catalogue);
    return ka.types === kb.types || ka.shape === kb.shape;
  }

  add(level: Level, catalogue: Catalogue): void {
    const k = duplicateKeys(level, catalogue);
    this.types.add(k.types);
    this.shapes.add(k.shape);
  }
}
