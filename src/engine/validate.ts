// Semantic checks (SPEC → Data model → "The validator rejects…"). Shape checks are in schema.ts;
// solvability and the stored `optimal` need the solver and live in validate-levels (#27).
import { rotatedVoxels } from './compile';
import { cellX, cellY, GRID_SIZE, inGrid, spotIndex } from './occupancy';
import { isOverhang } from './rotate';
import type { Level, PieceType, Voxel } from './types';

export type ValidationCode =
  // level
  | 'PIECE_COUNT'
  | 'BOAT_COUNT'
  | 'CELL_RANGE'
  | 'DUPLICATE_CELL'
  | 'UNKNOWN_TYPE'
  | 'BAD_ROTATION'
  | 'GATE_SIDE'
  | 'GATE_INDEX'
  | 'START_COLLISION'
  // piece types (catalogue, and every type a level uses)
  | 'LAYER0_OVERHANG'
  | 'OVERHANG_RANGE'
  | 'BAD_LAYER'
  | 'DUPLICATE_VOXEL'
  | 'DUPLICATE_ID'
  | 'BOAT_TYPE_COUNT';

export interface ValidationError {
  code: ValidationCode;
  message: string;
  /** Field path, e.g. `pieces[3].cell` or `sloop.voxels[2]`. */
  path?: string;
}

const err = (code: ValidationCode, message: string, path?: string): ValidationError =>
  path === undefined ? { code, message } : { code, message, path };

const showVoxel = (v: Voxel) => `(${String(v.dx)}, ${String(v.dy)}) layer ${String(v.layer)}`;

/** Voxel rules for one piece type: range, layer, no layer-0 overhang, no duplicates. */
export function validatePieceType(type: PieceType): ValidationError[] {
  const out: ValidationError[] = [];
  const seen = new Set<string>();
  type.voxels.forEach((v, i) => {
    const path = `${type.id}.voxels[${String(i)}]`;
    const { dx, dy } = v;
    const layer: number = v.layer; // untrusted data may hold anything
    if (![dx, dy].every((n) => Number.isInteger(n) && n >= -1 && n <= 3)) {
      out.push(
        err(
          'OVERHANG_RANGE',
          `${type.id}: voxel ${showVoxel(v)} reaches more than 1 spot past the cell edge`,
          path,
        ),
      );
    }
    if (layer !== 0 && layer !== 1 && layer !== 2) {
      out.push(err('BAD_LAYER', `${type.id}: voxel layer must be 0, 1 or 2`, path));
    } else if (layer === 0 && isOverhang(dx, dy)) {
      out.push(err('LAYER0_OVERHANG', `${type.id}: overhang ${showVoxel(v)} is on layer 0`, path));
    }
    const key = `${String(dx)},${String(dy)},${String(layer)}`;
    if (seen.has(key)) {
      out.push(err('DUPLICATE_VOXEL', `${type.id}: voxel ${showVoxel(v)} is listed twice`, path));
    }
    seen.add(key);
  });
  return out;
}

/** Catalogue rules: unique ids, exactly one boat type, and every piece type's voxel rules. */
export function validateCatalogue(catalogue: readonly PieceType[]): ValidationError[] {
  const out: ValidationError[] = [];
  const ids = new Set<string>();
  for (const t of catalogue) {
    if (ids.has(t.id)) out.push(err('DUPLICATE_ID', `piece type "${t.id}" is defined twice`, t.id));
    ids.add(t.id);
    out.push(...validatePieceType(t));
  }
  const boats = catalogue.filter((t) => t.kind === 'boat').length;
  if (boats !== 1) {
    out.push(
      err('BOAT_TYPE_COUNT', `the catalogue needs exactly 1 boat type, found ${String(boats)}`),
    );
  }
  return out;
}

/** Every SPEC rule for one level. An empty array means the level is valid. */
export function validateLevel(level: Level, catalogue: readonly PieceType[]): ValidationError[] {
  const out: ValidationError[] = [];
  const types = new Map(catalogue.map((t) => [t.id, t]));

  if (level.pieces.length !== 8) {
    out.push(
      err('PIECE_COUNT', `needs exactly 8 pieces, has ${String(level.pieces.length)}`, 'pieces'),
    );
  }

  let boats = 0;
  let placeable = true;
  const cells = new Map<number, number>();
  const checkedTypes = new Set<string>();
  level.pieces.forEach((p, i) => {
    const path = `pieces[${String(i)}]`;
    if (!Number.isInteger(p.cell) || p.cell < 0 || p.cell > 8) {
      out.push(err('CELL_RANGE', `cell ${String(p.cell)} is not 0–8`, `${path}.cell`));
      placeable = false;
    } else if (cells.has(p.cell)) {
      out.push(
        err(
          'DUPLICATE_CELL',
          `cell ${String(p.cell)} is used by pieces ${String(cells.get(p.cell))} and ${String(i)}`,
          `${path}.cell`,
        ),
      );
      placeable = false;
    } else cells.set(p.cell, i);

    if (![0, 90, 180, 270].includes(p.rot)) {
      out.push(
        err('BAD_ROTATION', `rotation ${String(p.rot)} is not 0, 90, 180 or 270`, `${path}.rot`),
      );
      placeable = false;
    }

    const type = types.get(p.type);
    if (!type) {
      out.push(err('UNKNOWN_TYPE', `unknown piece type "${p.type}"`, `${path}.type`));
      placeable = false;
      return;
    }
    if (type.kind === 'boat') boats++;
    if (!checkedTypes.has(type.id)) {
      checkedTypes.add(type.id);
      const typeErrors = validatePieceType(type);
      if (typeErrors.length > 0) placeable = false;
      out.push(...typeErrors);
    }
  });

  if (boats !== 1)
    out.push(err('BOAT_COUNT', `needs exactly 1 boat, has ${String(boats)}`, 'pieces'));

  if (!['N', 'E', 'S', 'W'].includes(level.gate.side)) {
    out.push(err('GATE_SIDE', `gate side ${level.gate.side} is not N, E, S or W`, 'gate.side'));
    placeable = false;
  }
  if (![0, 1, 2].includes(level.gate.index)) {
    out.push(
      err('GATE_INDEX', `gate index ${String(level.gate.index)} is not 0, 1 or 2`, 'gate.index'),
    );
    placeable = false;
  }

  if (placeable) out.push(...startCollisions(level, types));
  return out;
}

/** Voxels that already overlap in the starting layout (layers 1–2, margin included). */
function startCollisions(level: Level, types: ReadonlyMap<string, PieceType>): ValidationError[] {
  const out: ValidationError[] = [];
  const grid = new Int8Array(GRID_SIZE).fill(-1);
  const overhangAt = new Map<number, boolean>();
  level.pieces.forEach((p, i) => {
    const type = types.get(p.type);
    if (!type) return;
    for (const v of rotatedVoxels(type, p.rot)) {
      if (v.layer === 0) continue;
      const x = cellX(p.cell) + v.dx;
      const y = cellY(p.cell) + v.dy;
      if (!inGrid(x, y)) continue;
      const j = spotIndex(x, y, v.layer);
      const other = grid[j] ?? -1;
      const over = isOverhang(v.dx, v.dy);
      if (other >= 0) {
        const kinds = [overhangAt.get(j) ? 'overhang' : 'in-cell', over ? 'overhang' : 'in-cell'];
        out.push(
          err(
            'START_COLLISION',
            `pieces ${String(other)} (${level.pieces[other]?.type ?? '?'}) and ${String(i)} (${p.type}) ` +
              `both hold spot (${String(x)}, ${String(y)}) on layer ${String(v.layer)} (${kinds.join(' vs ')})`,
            `pieces[${String(i)}]`,
          ),
        );
      } else {
        grid[j] = i;
        overhangAt.set(j, over);
      }
    }
  });
  return out;
}
