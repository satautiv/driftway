// Text board printer (#23): review a level in the terminal without the 3D client.
//
// Two panes, low (layer 1) and high (layer 2), each the 9×9 spot grid with its 1-spot margin
// and cell borders. The gate is drawn as ≈ on the outer border.
//
//   B hull   m mast   = boom            T canopy   o rock / low object
//   ~ high overhang   _ low overhang    + an object on a centre spot (never hit)
//   · empty centre spot   . water   ░ water in the empty cell
import {
  apply,
  cellX,
  cellY,
  compileLevel,
  isCentre,
  isOverhang,
  solve,
  stateKey,
  type BoardState,
  type Catalogue,
  type CompiledLevel,
  type Level,
  type Move,
  validateLevel,
} from '../engine';

export interface ShowOptions {
  /** Print the optimal move list. */
  solve?: boolean;
  /** With `solve`: print the board after every move. */
  steps?: boolean;
}

/** `c3→N`, or `EXIT`. */
export function formatMove(m: Move): string {
  return m.kind === 'exit' ? 'EXIT' : `c${String(m.cell)}→${m.dir}`;
}

const SPOT_W = 2;

/** Glyph for spot (x, y) on `layer`, x and y in −1…9. */
function glyph(
  cl: CompiledLevel,
  state: BoardState,
  owner: (Int8Array | undefined)[],
  x: number,
  y: number,
  layer: 1 | 2,
): string {
  const inBoard = x >= 0 && x <= 8 && y >= 0 && y <= 8;
  const cell = inBoard ? Math.floor(y / 3) * 3 + Math.floor(x / 3) : -1;
  const o = owner[layer]?.[(y + 1) * 11 + (x + 1)] ?? -1;
  if (o >= 0) {
    const pieceCell = state.indexOf(o);
    const dx = x - cellX(pieceCell);
    const dy = y - cellY(pieceCell);
    const piece = cl.pieces[o];
    if (piece?.kind === 'boat') return layer === 1 ? 'B' : isCentre(dx, dy) ? 'm' : '=';
    if (isCentre(dx, dy)) return '+';
    if (isOverhang(dx, dy)) return layer === 1 ? '_' : '~';
    return layer === 1 ? 'o' : 'T';
  }
  if (!inBoard) return ' ';
  if (isCentre(x % 3, y % 3)) return '·';
  return state[cell] === -1 ? '░' : '.';
}

/** Owner piece per spot and layer (all voxels, centres included), −1 = free. */
function owners(cl: CompiledLevel, state: BoardState): (Int8Array | undefined)[] {
  const out = [undefined, new Int8Array(121).fill(-1), new Int8Array(121).fill(-1)];
  for (let c = 0; c < 9; c++) {
    const p = state[c] ?? -1;
    if (p < 0) continue;
    for (const v of cl.pieces[p]?.voxels ?? []) {
      if (v.layer === 0) continue;
      const x = cellX(c) + v.dx;
      const y = cellY(c) + v.dy;
      if (x < -1 || x > 9 || y < -1 || y > 9) continue;
      const g = out[v.layer];
      if (g) g[(y + 1) * 11 + (x + 1)] = p;
    }
  }
  return out;
}

/** One pane as lines. */
function pane(cl: CompiledLevel, state: BoardState, layer: 1 | 2): string[] {
  const own = owners(cl, state);
  const { side, index } = cl.gate;
  const seg = (gate: boolean, fill: string) => (gate ? '≈' : fill).repeat(3 * SPOT_W);
  const hBorder = (row: number, l: string, m: string, r: string) => {
    let s = ' '.repeat(SPOT_W) + l;
    for (let col = 0; col < 3; col++) {
      const gate =
        (row === 0 && side === 'N' && index === col) ||
        (row === 3 && side === 'S' && index === col);
      s += seg(gate, '─') + (col < 2 ? m : r);
    }
    return s + ' '.repeat(SPOT_W);
  };
  const spotRow = (y: number) => {
    const cellRow = Math.floor(y / 3);
    const vBorder = (left: boolean) => {
      const gate =
        y >= 0 &&
        y <= 8 &&
        ((left && side === 'W') || (!left && side === 'E')) &&
        index === cellRow;
      return gate ? '≈' : y >= 0 && y <= 8 ? '│' : ' ';
    };
    let s = glyph(cl, state, own, -1, y, layer).padEnd(SPOT_W) + vBorder(true);
    for (let x = 0; x <= 8; x++) {
      s += glyph(cl, state, own, x, y, layer).padEnd(SPOT_W);
      if (x % 3 === 2 && x < 8) s += y >= 0 && y <= 8 ? '│' : ' ';
    }
    return s + vBorder(false) + glyph(cl, state, own, 9, y, layer).padEnd(SPOT_W);
  };
  const lines = [spotRow(-1), hBorder(0, '┌', '┬', '┐')];
  for (let y = 0; y <= 8; y++) {
    lines.push(spotRow(y));
    if (y === 2 || y === 5) lines.push(hBorder(1, '├', '┼', '┤'));
  }
  lines.push(hBorder(3, '└', '┴', '┘'), spotRow(9));
  return lines.map((l) => l.replace(/\s+$/, ''));
}

/** Low and high panes side by side. */
export function renderBoard(cl: CompiledLevel, state: BoardState): string {
  const low = pane(cl, state, 1);
  const high = pane(cl, state, 2);
  const width = Math.max(...low.map((l) => l.length));
  const title = (t: string) => t.padEnd(width + 4);
  const out = [title('low (layer 1)') + 'high (layer 2)'];
  low.forEach((l, i) =>
    out.push((l + ' '.repeat(width + 4 - l.length) + (high[i] ?? '')).replace(/\s+$/, '')),
  );
  return out.join('\n');
}

/** The header: id, gate, optimal, seed, grade, and one line per piece with its class. */
export function renderHeader(level: Level, cl: CompiledLevel): string {
  const extra = level as Level & { grade?: number; trap?: number; tutorial?: { step: number } };
  const facts = [
    `gate ${level.gate.side}${String(level.gate.index)}`,
    `optimal ${String(level.optimal)}`,
    level.seed !== undefined ? `seed ${String(level.seed)}` : '',
    extra.grade !== undefined ? `grade ${extra.grade.toFixed(2)}` : '',
    extra.trap !== undefined ? `trap ${extra.trap.toFixed(2)}` : '',
    extra.tutorial ? `tutorial ${String(extra.tutorial.step)}` : '',
  ].filter((s) => s !== '');
  const lines = [`${level.id} (pack ${level.pack}): ${facts.join(', ')}`];
  const byCell = [...level.pieces].sort((a, b) => a.cell - b.cell);
  for (const p of byCell) {
    const i = level.pieces.indexOf(p);
    const cls = cl.classChars[cl.pieces[i]?.classId ?? 0] ?? '?';
    lines.push(`  c${String(p.cell)}: ${p.type}@${String(p.rot)} [${cls}]`);
  }
  lines.push(`  key ${stateKey(cl, cl.start)}`);
  return lines.join('\n');
}

/** Everything `npm run show` prints for one level. */
export function renderLevel(level: Level, catalogue: Catalogue, opts: ShowOptions = {}): string {
  const errors = validateLevel(level, catalogue);
  const cl = compileLevel(level, catalogue);
  const out = [renderHeader(level, cl)];
  for (const e of errors) out.push(`  INVALID ${e.code}: ${e.message}`);
  out.push('', renderBoard(cl, cl.start));
  if (opts.solve) {
    const s = solve(cl);
    if (!s) out.push('', 'unsolvable');
    else {
      out.push(
        '',
        `solution (${String(s.optimal)} move${s.optimal === 1 ? '' : 's'}): ${s.path.map(formatMove).join(', ')}`,
      );
      if (opts.steps) {
        let state = cl.start;
        s.path.forEach((m, i) => {
          if (m.kind === 'exit') return;
          state = apply(cl, state, m);
          out.push('', `after ${String(i + 1)}. ${formatMove(m)}`, renderBoard(cl, state));
        });
      }
    }
  }
  return out.join('\n');
}
