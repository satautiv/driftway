// Main-thread side of the solver worker (#36): a HintSource that never blocks the UI.
// If the worker can't answer a request, that request goes to the fallback (on the main
// thread); if the worker itself fails (it didn't load, or it crashed), every pending and
// later request does (#84). Hints never hang.
import type { BoardState, Level, Move } from '../engine';
import type { HintSource } from './hints';
import type { WorkerRequest, WorkerResponse } from './solverHandler';

/** The parts of a `Worker` this client uses (a fake in tests). */
export interface WorkerLike {
  onmessage: ((e: MessageEvent<WorkerResponse>) => void) | null;
  onerror: ((e: ErrorEvent) => void) | null;
  onmessageerror: ((e: MessageEvent) => void) | null;
  postMessage(msg: WorkerRequest): void;
  terminate(): void;
}

interface Pending {
  levelId: string;
  state: BoardState;
  resolve: (m: Move | null) => void;
}

export class WorkerHints implements HintSource {
  private worker: WorkerLike | null;
  private backupSource: HintSource | null = null;
  private next = 1;
  private readonly pending = new Map<number, Pending>();
  private readonly loaded = new Set<string>();
  /** Analysis times per level (ms), for the debug readout and tests. */
  readonly readyMs = new Map<string, number>();

  constructor(
    worker: WorkerLike,
    private readonly levels: (id: string) => Level | undefined,
    /** Built on first use, only if the worker fails. */
    private readonly fallback: () => HintSource,
  ) {
    this.worker = worker;
    worker.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'ready') {
        this.readyMs.set(m.levelId, m.ms);
        return;
      }
      const p = this.pending.get(m.reqId);
      if (!p) return;
      this.pending.delete(m.reqId);
      if (m.error === undefined) p.resolve(m.move);
      else {
        console.warn(`hint worker: ${m.error}; answering on the main thread`);
        this.ask(this.backup(), p);
      }
    };
    worker.onerror = (e) => {
      e.preventDefault();
      this.fail('error');
    };
    worker.onmessageerror = () => {
      this.fail('messageerror');
    };
  }

  /** Whether hints still come from the worker. */
  get usingWorker(): boolean {
    return this.worker !== null;
  }

  prepare(levelId: string): void {
    if (!this.worker) {
      this.backup().prepare(levelId);
      return;
    }
    if (this.loaded.has(levelId)) return;
    const level = this.levels(levelId);
    if (!level) return;
    this.loaded.add(levelId);
    this.worker.postMessage({ type: 'load', level });
  }

  hint(levelId: string, state: BoardState): Promise<Move | null> {
    if (!this.worker) return this.backup().hint(levelId, state);
    this.prepare(levelId);
    const worker = this.worker;
    const reqId = this.next++;
    return new Promise((resolve) => {
      this.pending.set(reqId, { levelId, state, resolve });
      worker.postMessage({ type: 'hint', reqId, levelId, state: Array.from(state) });
    });
  }

  private backup(): HintSource {
    this.backupSource ??= this.fallback();
    return this.backupSource;
  }

  private ask(src: HintSource, p: Pending): void {
    src.hint(p.levelId, p.state).then(p.resolve, () => {
      p.resolve(null);
    });
  }

  /** The worker is unusable: stop it and move every pending request to the fallback. */
  private fail(why: string): void {
    if (!this.worker) return;
    console.warn(`hint worker failed (${why}); hints now run on the main thread`);
    this.worker.terminate();
    this.worker = null;
    const src = this.backup();
    for (const p of this.pending.values()) this.ask(src, p);
    this.pending.clear();
  }
}
