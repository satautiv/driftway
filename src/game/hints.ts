// Hint sources for the controller. The browser uses the Web Worker client in
// hintWorkerClient.ts; tests and Node use the in-process one below.
import {
  cachedAnalysis,
  hintMove,
  type BoardState,
  type CompiledLevel,
  type Move,
} from '../engine';

export interface HintSource {
  /** Start analysing a level in the background (optional warm-up). */
  prepare(levelId: string): void;
  /** The next move of an optimal solution from `state`, or null. */
  hint(levelId: string, state: BoardState): Promise<Move | null>;
}

/** Same answer as the worker, computed on the calling thread. */
export function hintFor(cl: CompiledLevel, state: BoardState): Move | null {
  return hintMove(cachedAnalysis(cl), state);
}

export class LocalHints implements HintSource {
  constructor(private readonly levels: ReadonlyMap<string, CompiledLevel>) {}
  prepare(): void {
    // Analysis happens on the first hint.
  }
  hint(levelId: string, state: BoardState): Promise<Move | null> {
    const cl = this.levels.get(levelId);
    return Promise.resolve(cl ? hintFor(cl, state) : null);
  }
}
