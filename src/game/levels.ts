// The bundled catalogue and level packs, validated on load, compiled on demand.
import catalogueJson from '../data/pieces.json';
import p1 from '../data/levels/p1.json';
import p2 from '../data/levels/p2.json';
import { compileLevel, loadCatalogue, loadPack, type CompiledLevel, type Level } from '../engine';

/** Player-facing pack names (the generator's PACKS config has the same; a test checks). */
export const PACK_NAMES: Readonly<Record<string, string>> = {
  p1: 'Still Water',
  p2: 'Pine Shore',
};

export const catalogue = loadCatalogue(catalogueJson);
export const packs: readonly { id: string; levels: readonly Level[] }[] = [
  { id: 'p1', levels: loadPack(p1) },
  { id: 'p2', levels: loadPack(p2) },
];

export const allLevels: readonly Level[] = packs.flatMap((p) => p.levels);
const byId = new Map(allLevels.map((l) => [l.id, l]));
const compiled = new Map<string, CompiledLevel>();

export function levelById(id: string): Level | undefined {
  return byId.get(id);
}

export function compiledLevel(id: string): CompiledLevel | undefined {
  let cl = compiled.get(id);
  if (!cl) {
    const lv = byId.get(id);
    if (!lv) return undefined;
    cl = compileLevel(lv, catalogue);
    compiled.set(id, cl);
  }
  return cl;
}
