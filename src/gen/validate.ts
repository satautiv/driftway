// Level validation (SPEC → Testing → Level validation, #27). For every committed level: the
// schema (checked when the pack is read), the semantic rules, no collision at the start,
// solvable, and the stored `optimal` equal to a fresh solve. Plus unique ids across packs and
// `pack` matching the file name.
import { compileLevel, solve, validateLevel, type Catalogue } from '../engine';
import type { PackFile } from './data';

export interface LevelProblem {
  level: string;
  rule: string;
  expected: string;
  actual: string;
}

export function validatePacks(packs: readonly PackFile[], catalogue: Catalogue): LevelProblem[] {
  const out: LevelProblem[] = [];
  const seen = new Map<string, string>();
  for (const pack of packs) {
    for (const level of pack.levels) {
      const problem = (rule: string, expected: string, actual: string) =>
        out.push({ level: level.id, rule, expected, actual });
      const where = seen.get(level.id);
      if (where !== undefined) problem('unique id', 'unique', `also in ${where}.json`);
      seen.set(level.id, pack.name);
      if (level.pack !== pack.name) problem('pack = file name', pack.name, level.pack);

      const errors = validateLevel(level, catalogue);
      for (const e of errors) problem(e.code, 'valid', e.message);
      if (errors.length > 0) continue;

      const s = solve(compileLevel(level, catalogue));
      if (!s) problem('solvable', 'solvable', 'unsolvable');
      else if (s.optimal !== level.optimal) {
        problem('optimal', String(s.optimal), String(level.optimal));
      }
    }
  }
  return out;
}

/** A plain-text table of problems. */
export function formatProblems(problems: readonly LevelProblem[]): string {
  const rows = [
    ['level', 'rule', 'expected', 'actual'],
    ...problems.map((p) => [p.level, p.rule, p.expected, p.actual]),
  ];
  const widths = [0, 1, 2].map((i) => Math.max(...rows.map((r) => (r[i] ?? '').length)));
  return rows
    .map((r) => r.map((c, i) => (i < 3 ? c.padEnd(widths[i] ?? 0) : c)).join('  '))
    .join('\n');
}
