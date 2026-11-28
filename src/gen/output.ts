// Pack file output (#26): pretty JSON with a stable key order, formatted by the repo's
// Prettier config so `npm run lint` accepts generated files as they are.
import { format, resolveConfig } from 'prettier';
import type { Level } from '../engine';

const KEYS = [
  'id',
  'pack',
  'pieces',
  'gate',
  'optimal',
  'seed',
  'grade',
  'trap',
  'tutorial',
] as const;

/** Levels as JSON text, one piece per line, keys in SPEC order then the optional extras. */
export function packJson(levels: readonly Level[]): string {
  const inline = (o: unknown) =>
    JSON.stringify(o)
      .replace(/([:,])/g, '$1 ')
      .replace(/\{/g, '{ ')
      .replace(/\}/g, ' }');
  const parts = levels.map((l) => {
    const rec = l as unknown as Record<string, unknown>;
    const fields = KEYS.filter((k) => rec[k] !== undefined).map((k) => {
      if (k === 'pieces') {
        const ps = l.pieces.map(
          (p) => `      ${inline({ type: p.type, rot: p.rot, cell: p.cell })}`,
        );
        return `    "pieces": [\n${ps.join(',\n')}\n    ]`;
      }
      return `    ${JSON.stringify(k)}: ${inline(rec[k])}`;
    });
    return `  {\n${fields.join(',\n')}\n  }`;
  });
  return `[\n${parts.join(',\n')}\n]\n`;
}

/** `packJson`, run through Prettier with the config that applies to `file`. */
export async function formatPack(levels: readonly Level[], file: string): Promise<string> {
  const config = (await resolveConfig(file)) ?? {};
  return format(packJson(levels), { ...config, filepath: file });
}
