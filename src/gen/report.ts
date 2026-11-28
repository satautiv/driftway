// Pack reports (#26, #29): histograms of optimal and trap, and piece usage per type.
import type { Level } from '../engine';

function bar(n: number, scale = 1): string {
  return '█'.repeat(Math.round(n * scale));
}

/** A Markdown section for one pack. */
export function packReport(title: string, levels: readonly Level[]): string {
  const out = [`## ${title}`, ''];
  const opts = levels.map((l) => l.optimal);
  const traps = levels.map((l) => l.trap ?? 0);
  const min = Math.min(...opts);
  const max = Math.max(...opts);
  out.push(`${String(levels.length)} levels, optimal ${String(min)}–${String(max)} moves.`, '');
  out.push('Optimal moves (exit included):', '', '```text');
  for (let o = min; o <= max; o++) {
    const n = opts.filter((x) => x === o).length;
    out.push(`${String(o).padStart(3)} │ ${bar(n)} ${n > 0 ? String(n) : ''}`.trimEnd());
  }
  out.push('```', '', 'Trap score (0 = no traps, 1 = every first move leads away):', '', '```text');
  for (let b = 0; b < 10; b++) {
    const lo = b / 10;
    const n = traps.filter((t) => t >= lo && (t < lo + 0.1 || (b === 9 && t <= 1))).length;
    if (n > 0) out.push(`${lo.toFixed(1)}–${(lo + 0.1).toFixed(1)} │ ${bar(n)} ${String(n)}`);
  }
  out.push('```', '');
  const usage = new Map<string, number>();
  for (const l of levels) for (const p of l.pieces) usage.set(p.type, (usage.get(p.type) ?? 0) + 1);
  out.push('Piece usage (placements over the whole pack):', '', '| Type | Uses |', '| --- | --- |');
  for (const [t, n] of [...usage].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
    out.push(`| \`${t}\` | ${String(n)} |`);
  }
  out.push(
    '',
    '| Level | Optimal | Trap | Grade | Seed | Note |',
    '| --- | --- | --- | --- | --- | --- |',
  );
  for (const l of levels) {
    out.push(
      `| ${l.id} | ${String(l.optimal)} | ${(l.trap ?? 0).toFixed(3)} | ${(l.grade ?? 0).toFixed(2)} | ${String(l.seed ?? '')} | ${l.tutorial ? `tutorial ${String(l.tutorial.step)}` : ''} |`,
    );
  }
  return out.join('\n');
}
