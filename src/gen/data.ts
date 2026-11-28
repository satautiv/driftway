// File access for the Node-only tools: the catalogue and the committed level packs.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCatalogue, loadPack, type Level, type PieceType } from '../engine';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const DATA_DIR = join(ROOT, 'src/data');
export const LEVELS_DIR = join(DATA_DIR, 'levels');
export const CATALOGUE_FILE = join(DATA_DIR, 'pieces.json');

const readJson = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8'));

/** `src/data/pieces.json`, parsed and validated. */
export function readCatalogue(file = CATALOGUE_FILE): PieceType[] {
  return loadCatalogue(readJson(file));
}

export interface PackFile {
  /** File name without `.json`, e.g. `p1`. */
  name: string;
  file: string;
  levels: Level[];
}

/** Every `src/data/levels/*.json`, sorted by name. */
export function readPacks(dir = LEVELS_DIR): PackFile[] {
  let names: string[];
  try {
    names = readdirSync(dir).filter((f) => f.endsWith('.json'));
  } catch {
    return [];
  }
  return names.sort().map((f) => {
    const file = join(dir, f);
    return { name: f.slice(0, -5), file, levels: loadPack(readJson(file)) };
  });
}

/** Read one level file (an object or a one-level array), for `show --file`. */
export function readLevelFile(file: string): Level[] {
  const raw = readJson(file);
  return loadPack(Array.isArray(raw) ? raw : [raw]);
}
