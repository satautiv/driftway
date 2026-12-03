// Level + catalogue → an immutable CompiledLevel that the rest of the engine runs on.
// PLAN §1.3: flat Int8Array voxels plus a fast-path subset; SPEC class rules for keys.
import { DataError } from './errors';
import { isCentre, isOverhang, rotateVoxels } from './rotate';
import type { BoardState, Dir, Layer, Level, PieceType, Rotation, Side, Voxel } from './types';

export type Catalogue = readonly PieceType[];

export interface CompileOptions {
  /**
   * Leave a layer with no overhang anywhere in this level out of obstacle classes
   * (SPEC class rule, optional part). Default true.
   */
  dropLayers?: boolean;
  /** Class = type + rotation only (tests). Default false. */
  strictClasses?: boolean;
}

export interface CompiledPiece {
  readonly index: number;
  readonly typeId: string;
  readonly rot: Rotation;
  readonly kind: PieceType['kind'];
  /** Rotated voxels, every layer. */
  readonly voxels: readonly Voxel[];
  /** The same voxels as `dx, dy, layer` triples. Treat as read-only. */
  readonly flat: Int8Array;
  /**
   * Fast-path triples: `flat` minus layer 0, centre-spot voxels and every layer that has
   * no overhang anywhere in this level. Those voxels can never collide. Treat as read-only.
   */
  readonly fast: Int8Array;
  /** 0 = boat; obstacles 1…8. Pieces with the same class are interchangeable. */
  readonly classId: number;
}

export interface CompiledLevel {
  readonly id: string;
  readonly pieces: readonly CompiledPiece[];
  /** Index of the boat piece. */
  readonly boat: number;
  readonly gate: Readonly<{ side: Side; index: 0 | 1 | 2 }>;
  /** Edge cell next to the gate. */
  readonly gateCell: number;
  /** Direction of the exit slide. */
  readonly gateDir: Dir;
  /** Layers (0, 1, 2) that have at least one overhang voxel in this level. */
  readonly overhangLayers: readonly [boolean, boolean, boolean];
  /** Number of distinct classes (boat included). */
  readonly classCount: number;
  /** One char per class id for `stateKey`: 'B' for the boat, then 'a', 'b', … */
  readonly classChars: string;
  /** Start state. Treat as read-only: copy before changing (`apply` never mutates). */
  readonly start: BoardState;
}

/** Cell holding the gate, from #1 item 11: N/S index = column, E/W index = row. */
export function gateCell(side: Side, index: number): number {
  switch (side) {
    case 'N':
      return index;
    case 'S':
      return 6 + index;
    case 'W':
      return index * 3;
    case 'E':
      return index * 3 + 2;
  }
}

const rotCache = new WeakMap<PieceType, Map<Rotation, readonly Voxel[]>>();

/** Rotated voxels for a type, computed once per (type, rotation) and cached. */
export function rotatedVoxels(type: PieceType, rot: Rotation): readonly Voxel[] {
  let byRot = rotCache.get(type);
  if (!byRot) {
    byRot = new Map();
    rotCache.set(type, byRot);
  }
  let v = byRot.get(rot);
  if (!v) {
    v = Object.freeze(rotateVoxels(type.voxels, rot).map((x) => Object.freeze(x)));
    byRot.set(rot, v);
  }
  return v;
}

function toFlat(voxels: readonly Voxel[]): Int8Array {
  const out = new Int8Array(voxels.length * 3);
  voxels.forEach((v, i) => {
    out[i * 3] = v.dx;
    out[i * 3 + 1] = v.dy;
    out[i * 3 + 2] = v.layer;
  });
  return out;
}

function voxelKey(voxels: readonly Voxel[], keep: (v: Voxel) => boolean): string {
  return voxels
    .filter(keep)
    .map((v) => `${String(v.layer)}:${String(v.dx)},${String(v.dy)}`)
    .sort()
    .join(' ');
}

export function compileLevel(
  level: Level,
  catalogue: Catalogue,
  options: CompileOptions = {},
): CompiledLevel {
  const { dropLayers = true, strictClasses = false } = options;
  const types = new Map(catalogue.map((t) => [t.id, t]));
  // Exactly one empty cell: a full board makes the solver's empty-cell scan run forever (#85).
  if (level.pieces.length !== 8) {
    throw new DataError(
      `level ${level.id}: needs exactly 8 pieces, has ${String(level.pieces.length)}`,
    );
  }

  const rotated = level.pieces.map((p) => {
    const type = types.get(p.type);
    if (!type) throw new DataError(`level ${level.id}: unknown piece type "${p.type}"`);
    return { p, type, voxels: rotatedVoxels(type, p.rot) };
  });

  const boatCount = rotated.filter((r) => r.type.kind === 'boat').length;
  const boat = rotated.findIndex((r) => r.type.kind === 'boat');
  if (boatCount !== 1) {
    throw new DataError(`level ${level.id}: needs exactly 1 boat, found ${String(boatCount)}`);
  }

  const overhangLayers: [boolean, boolean, boolean] = [false, false, false];
  for (const r of rotated) {
    for (const v of r.voxels) if (isOverhang(v.dx, v.dy)) overhangLayers[v.layer] = true;
  }
  const live = (l: Layer) => overhangLayers[l];

  // Classes: boat = 0; obstacles numbered by first appearance.
  const classOf = new Map<string, number>();
  const classIds = rotated.map((r) => {
    if (r.type.kind === 'boat') return 0;
    const key = strictClasses
      ? `${r.type.id}@${String(r.p.rot)}`
      : voxelKey(
          r.voxels,
          (v) => v.layer !== 0 && !isCentre(v.dx, v.dy) && (!dropLayers || live(v.layer)),
        );
    let id = classOf.get(key);
    if (id === undefined) {
      id = classOf.size + 1;
      classOf.set(key, id);
    }
    return id;
  });
  const classCount = classOf.size + 1;
  let classChars = 'B';
  for (let i = 1; i < classCount; i++) classChars += String.fromCharCode(96 + i);

  const pieces = rotated.map((r, index) =>
    Object.freeze({
      index,
      typeId: r.type.id,
      rot: r.p.rot,
      kind: r.type.kind,
      voxels: r.voxels,
      flat: toFlat(r.voxels),
      fast: toFlat(r.voxels.filter((v) => v.layer !== 0 && live(v.layer) && !isCentre(v.dx, v.dy))),
      classId: classIds[index] ?? 0,
    } satisfies CompiledPiece),
  );

  const start = new Int8Array(9).fill(-1);
  level.pieces.forEach(({ cell }, i) => {
    if (!Number.isInteger(cell) || cell < 0 || cell > 8) {
      throw new DataError(`level ${level.id}: cell ${String(cell)} is out of range`);
    }
    if (start[cell] !== -1) {
      throw new DataError(`level ${level.id}: cell ${String(cell)} is used twice`);
    }
    start[cell] = i;
  });

  return Object.freeze({
    id: level.id,
    pieces: Object.freeze(pieces),
    boat,
    gate: Object.freeze({ ...level.gate }),
    gateCell: gateCell(level.gate.side, level.gate.index),
    gateDir: level.gate.side,
    overhangLayers: Object.freeze(overhangLayers),
    classCount,
    classChars,
    start,
  });
}
