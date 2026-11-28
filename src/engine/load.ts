// Parse raw JSON into typed catalogue/level data, or throw a readable error.
import * as z from 'zod/mini';
import { DataError } from './errors';
import { LevelSchema, PieceTypeSchema } from './schema';
import { validateCatalogue } from './validate';
import type { Level, PieceType } from './types';

export { DataError };

/** `pieces[3].rot` style path. */
export function formatPath(path: readonly PropertyKey[]): string {
  let out = '';
  for (const p of path) {
    if (typeof p === 'number') out += `[${String(p)}]`;
    else out += (out === '' ? '' : '.') + String(p);
  }
  return out === '' ? '(root)' : out;
}

function describe(error: z.core.$ZodError): string {
  return error.issues.map((i) => `${formatPath(i.path)}: ${i.message}`).join('; ');
}

function idOf(raw: unknown, index: number): string {
  if (typeof raw === 'object' && raw !== null && 'id' in raw && typeof raw.id === 'string') {
    return raw.id;
  }
  return `#${String(index)}`;
}

/**
 * Parse `src/data/pieces.json` and run `validateCatalogue`. Throws `DataError` naming the
 * piece and path.
 */
export function loadCatalogue(json: unknown): PieceType[] {
  if (!Array.isArray(json)) throw new DataError('catalogue: expected an array of piece types');
  const out: PieceType[] = [];
  json.forEach((raw: unknown, i) => {
    const r = PieceTypeSchema.safeParse(raw);
    if (!r.success) throw new DataError(`piece ${idOf(raw, i)}: ${describe(r.error)}`);
    out.push(r.data as PieceType);
  });
  const errors = validateCatalogue(out);
  if (errors.length > 0) {
    throw new DataError(`catalogue: ${errors.map((e) => e.message).join('; ')}`);
  }
  return out;
}

/** Parse one level. Throws `DataError` naming the level id and path. */
export function loadLevel(json: unknown, index = 0): Level {
  const r = LevelSchema.safeParse(json);
  if (!r.success) throw new DataError(`level ${idOf(json, index)}: ${describe(r.error)}`);
  return r.data as Level;
}

/** Parse `src/data/levels/<pack>.json` (an array of levels). */
export function loadPack(json: unknown): Level[] {
  if (!Array.isArray(json)) throw new DataError('pack: expected an array of levels');
  return json.map((raw: unknown, i) => loadLevel(raw, i));
}
