// Controller: the only owner of game state (SPEC → Architecture rules, PLAN §3.3).
// DOM-free. render/ and ui/ reach it only through `Intents`, `GameSnapshot` and `BoardView`.
import {
  apply,
  cellX,
  cellY,
  DIR_VEC,
  emptyCell,
  isExitLegal,
  neighbour,
  OPPOSITE,
  reverseMove,
  stars,
  stateKey,
  tryMove as engineTry,
  type BoardState,
  type Collision,
  type CompiledLevel,
  type Move,
  type Catalogue,
} from '../engine';
import { Emitter } from './emitter';
import type { HintSource } from './hints';
import { Progress } from './progress';
import { boardSnapshot } from './snapshot';
import type {
  BoardView,
  BumpInfo,
  Dir,
  GameSnapshot,
  GameStatus,
  Intents,
  LevelResult,
} from './types';

type Slide = Extract<Move, { kind: 'slide' }>;

/** One undo-history entry: the position's class key and the move that reached it. */
interface Entry {
  key: string;
  move: Slide | null;
}

export interface LevelInfo {
  cl: CompiledLevel;
  packId: string;
  levelNumber: number;
  optimal: number;
}

export interface ControllerEvents extends Record<string, unknown> {
  change: GameSnapshot;
  complete: LevelResult;
  /** A blocked move (for sound and haptics later, #42/#43). */
  bump: BumpInfo;
  slide: { piece: number };
}

export interface ControllerDeps {
  view: BoardView;
  catalogue: Catalogue;
  hints?: HintSource;
  progress?: Progress;
}

type Action = () => Promise<void>;

export class GameController implements Intents {
  readonly events = new Emitter<ControllerEvents>();
  readonly progress: Progress;

  private level: LevelInfo | null = null;
  private state: BoardState = new Int8Array(9);
  private history: Entry[] = [];
  private index = new Map<string, number>();
  private status: GameStatus = 'loading';
  private hinted = false;
  private xray = false;
  private queued: Action | null = null;
  /** Bumped by load/restart so a stale async hint can't land on a new board. */
  private epoch = 0;

  constructor(private readonly deps: ControllerDeps) {
    this.progress = deps.progress ?? new Progress();
  }

  // ── Level lifecycle ──────────────────────────────────────────────────────

  load(level: LevelInfo): void {
    this.level = level;
    this.epoch++;
    this.queued = null;
    this.reset();
    this.deps.view.load(boardSnapshot(level.cl, this.deps.catalogue));
    this.deps.view.setXray(this.xray);
    this.deps.hints?.prepare(level.cl.id);
    this.status = 'playing';
    this.changed();
  }

  /** The current board (a copy). */
  board(): BoardState {
    return this.state.slice();
  }

  snapshot(): GameSnapshot {
    const lv = this.level;
    const prog = lv ? this.progress.get(lv.cl.id) : undefined;
    return {
      levelId: lv?.cl.id ?? '',
      packId: lv?.packId ?? '',
      levelNumber: lv?.levelNumber ?? 0,
      moves: this.moves,
      optimal: lv?.optimal ?? 0,
      best: prog?.best ?? null,
      bestStars: prog?.stars ?? 0,
      hinted: this.hinted,
      hints: null,
      canUndo: this.history.length > 1 && this.status !== 'complete' && this.status !== 'exiting',
      status: this.status,
      xray: this.xray,
    };
  }

  /** Loop-free path length (history length − 1). */
  get moves(): number {
    return Math.max(0, this.history.length - 1);
  }

  // ── Intents ──────────────────────────────────────────────────────────────

  tryMove(cell: number, dir: Dir): void {
    this.input(() => this.doPush(cell, dir));
  }

  tapCell(cell: number): void {
    this.input(() => this.doTap(cell));
  }

  pushToward(dir: Dir): void {
    this.input(() => {
      const from = neighbour(emptyCell(this.state), OPPOSITE[dir]);
      return from < 0 ? Promise.resolve() : this.doPush(from, dir);
    });
  }

  exit(): void {
    this.input(() => this.doExit());
  }

  undo(): void {
    this.input(() => this.doUndo());
  }

  restart(): void {
    // After a win the input queue is closed, but Replay must still work (#80).
    if (this.status === 'complete') {
      if (this.level) this.load(this.level);
      return;
    }
    this.input(() => {
      if (!this.level) return Promise.resolve();
      this.load(this.level);
      return Promise.resolve();
    });
  }

  hint(): void {
    this.input(() => this.doHint());
  }

  toggleXray(): void {
    this.xray = !this.xray;
    this.deps.view.setXray(this.xray);
    this.changed();
  }

  // ── Input queue (SPEC → Input: queue 1 move during an animation) ─────────

  private input(action: Action): void {
    if (this.status === 'playing') {
      void this.run(action);
    } else if (this.status === 'animating' && this.queued === null) {
      this.queued = action;
    }
    // Otherwise drop it: a second input while one is queued, or input after the win.
  }

  private async run(action: Action): Promise<void> {
    let next: Action | null = action;
    while (next) {
      await next();
      // Two runs can overlap: a hint waits on the worker with the status still 'playing', so
      // a move can start meanwhile. Only an idle board may take the queued move; otherwise
      // leave it for the run whose animation is still going (#83).
      if (this.status !== 'playing') return;
      next = this.queued;
      this.queued = null;
    }
  }

  private async animate(fn: () => Promise<void>): Promise<void> {
    this.status = 'animating';
    this.changed();
    try {
      await fn();
    } finally {
      // `fn` may have moved on (a restart reloads the level), so only end our own animation.
      if (this.statusNow() === 'animating') this.status = 'playing';
    }
  }

  // ── Moves ────────────────────────────────────────────────────────────────

  private doTap(cell: number): Promise<void> {
    const lv = this.level;
    if (!lv) return Promise.resolve();
    const { cl } = lv;
    const atGate = this.state[cell] === cl.boat && cell === cl.gateCell;
    // #1 item 10: if the exit is legal, it wins over a slide.
    if (atGate && isExitLegal(cl, this.state)) return this.doExit();
    const e = emptyCell(this.state);
    for (const dir of ['N', 'E', 'S', 'W'] as const) {
      if (neighbour(cell, dir) === e) return this.doPush(cell, dir);
    }
    return atGate ? this.doExit() : Promise.resolve();
  }

  private doPush(cell: number, dir: Dir): Promise<void> {
    const lv = this.level;
    if (!lv) return Promise.resolve();
    const { cl } = lv;
    if (this.state[cell] === cl.boat && cell === cl.gateCell && dir === cl.gateDir) {
      return this.doExit();
    }
    const to = neighbour(cell, dir);
    if (to < 0 || this.state[to] !== -1) return Promise.resolve();
    return this.doSlide({ kind: 'slide', cell, dir });
  }

  private async doSlide(move: Slide): Promise<void> {
    const lv = this.level;
    if (!lv) return;
    const { cl } = lv;
    const piece = this.state[move.cell] ?? -1;
    this.deps.view.showHint(null);
    const r = engineTry(cl, this.state, move);
    if (!r.ok) {
      if (r.collision) await this.bump(piece, move.cell, move.dir, r.collision);
      return;
    }
    this.state = r.next;
    this.record(move);
    const to = neighbour(move.cell, move.dir);
    this.events.emit('slide', { piece });
    await this.animate(() => this.deps.view.playSlide(piece, move.cell, to, move.dir));
    this.changed();
  }

  private async doExit(): Promise<void> {
    const lv = this.level;
    if (!lv) return;
    const { cl } = lv;
    if (this.state[cl.gateCell] !== cl.boat) return;
    this.deps.view.showHint(null);
    const r = engineTry(cl, this.state, { kind: 'exit' });
    if (!r.ok) {
      if (r.collision) await this.bump(cl.boat, cl.gateCell, cl.gateDir, r.collision);
      return;
    }
    const moves = this.moves + 1;
    const epoch = this.epoch;
    const hinted = this.hinted;
    this.status = 'exiting';
    this.changed();
    await this.deps.view.playExit(cl.boat, cl.gateDir);
    // The boat is out, so the solve counts even if the player left during the animation.
    const s = stars(moves, lv.optimal, hinted);
    const prevBest = this.progress.get(cl.id)?.best;
    const newBest = this.progress.record(cl.id, moves, s, hinted);
    // A level loaded meanwhile (back + pick, which also cuts the animation short) owns the
    // board now: don't mark it complete or show this result on it (#81).
    if (epoch !== this.epoch) return;
    this.status = 'complete';
    // The history keeps its length; the exit move is shown in the result.
    this.changed();
    this.events.emit('complete', {
      levelId: cl.id,
      moves,
      optimal: lv.optimal,
      stars: s,
      hinted,
      best: prevBest === undefined ? moves : Math.min(prevBest, moves),
      newBest,
    });
  }

  private async doUndo(): Promise<void> {
    const lv = this.level;
    const last = this.history[this.history.length - 1];
    if (!lv || !last?.move) return;
    this.deps.view.showHint(null);
    // Moves are reversible (#21), so the reverse of the last recorded move is always legal
    // on the current board, even after a loop cut swapped identical tiles (#1 item 19).
    const back = reverseMove(last.move);
    const piece = this.state[back.cell] ?? -1;
    this.state = apply(lv.cl, this.state, back);
    this.history.pop();
    this.index.delete(last.key);
    await this.animate(() =>
      this.deps.view.playSlide(piece, back.cell, last.move?.cell ?? back.cell, back.dir),
    );
    this.changed();
  }

  private async doHint(): Promise<void> {
    const lv = this.level;
    const src = this.deps.hints;
    if (!lv || !src) return;
    const epoch = this.epoch;
    const state = this.state.slice();
    const move = await src.hint(lv.cl.id, state);
    // Too late once the boat is leaving: it gave no help, so it doesn't cap the stars (#82).
    const live = this.status === 'playing' || this.status === 'animating';
    if (epoch !== this.epoch || !move || !live) return;
    // A hint caps this solve at 2★ (SPEC → Hints), even if the board moved meanwhile.
    this.hinted = true;
    if (stateKey(lv.cl, state) !== stateKey(lv.cl, this.state)) {
      this.changed();
      return;
    }
    this.deps.view.showHint(
      move.kind === 'exit'
        ? { cell: lv.cl.gateCell, dir: lv.cl.gateDir, exit: true }
        : { cell: move.cell, dir: move.dir, exit: false },
    );
    this.changed();
  }

  private async bump(piece: number, cell: number, dir: Dir, c: Collision): Promise<void> {
    const v = DIR_VEC[dir];
    const info: BumpInfo = {
      k: c.k,
      spot: { ...c.voxel },
      moverVoxel: {
        dx: c.voxel.x - c.k * v.dx - cellX(cell),
        dy: c.voxel.y - c.k * v.dy - cellY(cell),
        layer: c.voxel.layer,
      },
      otherPiece: c.otherPiece,
    };
    this.events.emit('bump', info);
    await this.animate(() => this.deps.view.playBump(piece, cell, dir, info));
    this.changed();
  }

  // ── Undo history (SPEC → Hints, undo and restart; #1 items 7, 18, 19) ────

  private reset(): void {
    const lv = this.level;
    this.state = lv ? lv.cl.start.slice() : new Int8Array(9);
    this.hinted = false;
    const key = lv ? stateKey(lv.cl, this.state) : '';
    this.history = [{ key, move: null }];
    this.index = new Map([[key, 0]]);
  }

  /** After a legal slide: cut a loop back to the earlier entry, or push a new one. */
  private record(move: Slide): void {
    const lv = this.level;
    if (!lv) return;
    const key = stateKey(lv.cl, this.state);
    const at = this.index.get(key);
    if (at !== undefined) {
      // The board is kept as it is; only the history is shortened.
      for (const e of this.history.splice(at + 1)) this.index.delete(e.key);
    } else {
      this.index.set(key, this.history.length);
      this.history.push({ key, move });
    }
  }

  /** Read the status without the type narrowing an earlier assignment left behind. */
  private statusNow(): GameStatus {
    return this.status;
  }

  private changed(): void {
    this.events.emit('change', this.snapshot());
  }
}
