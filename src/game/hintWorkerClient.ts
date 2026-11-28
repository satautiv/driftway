// Main-thread side of the solver worker (#36): a HintSource that never blocks the UI.
import type { BoardState, Level, Move } from '../engine';
import type { HintSource } from './hints';
import type { WorkerRequest, WorkerResponse } from './solverWorker';
import SolverWorker from './solverWorker?worker';

export class WorkerHints implements HintSource {
  private readonly worker: Worker;
  private next = 1;
  private readonly pending = new Map<number, (m: Move | null) => void>();
  private readonly loaded = new Set<string>();
  /** Analysis times per level (ms), for the debug readout and tests. */
  readonly readyMs = new Map<string, number>();

  constructor(private readonly levels: (id: string) => Level | undefined) {
    this.worker = new SolverWorker();
    this.worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const m = e.data;
      if (m.type === 'ready') {
        this.readyMs.set(m.levelId, m.ms);
        return;
      }
      this.pending.get(m.reqId)?.(m.move);
      this.pending.delete(m.reqId);
    };
  }

  private send(msg: WorkerRequest): void {
    this.worker.postMessage(msg);
  }

  prepare(levelId: string): void {
    if (this.loaded.has(levelId)) return;
    const level = this.levels(levelId);
    if (!level) return;
    this.loaded.add(levelId);
    this.send({ type: 'load', level });
  }

  hint(levelId: string, state: BoardState): Promise<Move | null> {
    this.prepare(levelId);
    const reqId = this.next++;
    return new Promise((resolve) => {
      this.pending.set(reqId, resolve);
      this.send({ type: 'hint', reqId, levelId, state: Array.from(state) });
    });
  }
}
