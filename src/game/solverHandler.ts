// The solver worker's message handling (#36), kept apart from the worker globals so it can
// be tested in Node. It runs the full analysis once per level, then answers hints in
// O(neighbours). Messages are plain JSON.
import catalogueJson from '../data/pieces.json';
import {
  compileLevel,
  loadCatalogue,
  loadLevel,
  solve,
  type CompiledLevel,
  type Move,
} from '../engine';
import { hintFor } from './hints';

export type WorkerRequest =
  | { type: 'load'; level: unknown }
  | { type: 'hint'; reqId: number; levelId: string; state: number[] };

export type WorkerResponse =
  | { type: 'ready'; levelId: string; ms: number }
  /** `error` is set when the worker couldn't answer; the client then asks its fallback (#84). */
  | { type: 'hint'; reqId: number; move: Move | null; error?: string };

/** A message handler for the worker. `defer` schedules the idle-time analysis. */
export function createSolverHandler(
  post: (msg: WorkerResponse) => void,
  defer: (f: () => void) => void = (f) => setTimeout(f, 0),
): (msg: WorkerRequest) => void {
  const catalogue = loadCatalogue(catalogueJson);
  const levels = new Map<string, CompiledLevel>();
  const ready = new Set<string>();

  /** Analyse (and cache) a level; a no-op once done. */
  function warm(cl: CompiledLevel): void {
    if (ready.has(cl.id)) return;
    const t0 = performance.now();
    hintFor(cl, cl.start);
    ready.add(cl.id);
    post({ type: 'ready', levelId: cl.id, ms: performance.now() - t0 });
  }

  function load(raw: unknown): void {
    const level = loadLevel(raw);
    let cl = levels.get(level.id);
    if (!cl) {
      cl = compileLevel(level, catalogue);
      levels.set(level.id, cl);
    }
    // Analyse in idle time right after the load, so the first hint is instant. If this
    // throws, hints still work through the early-exit BFS below (or the client's fallback).
    const target = cl;
    defer(() => {
      try {
        warm(target);
      } catch {
        // Logged by the hint that fails, if any.
      }
    });
  }

  function hint(levelId: string, raw: number[]): Move | null {
    const cl = levels.get(levelId);
    // The client always sends 'load' first, so an unknown level means its load failed.
    if (!cl) throw new Error(`level ${levelId} isn't loaded`);
    const state = Int8Array.from(raw);
    // The cached analysis covers every reachable board. If it isn't built yet, an
    // early-exit BFS from this board answers faster than the full analysis.
    return ready.has(cl.id) ? hintFor(cl, state) : (solve(cl, state)?.path[0] ?? null);
  }

  return (msg) => {
    if (msg.type === 'load') {
      try {
        load(msg.level);
      } catch {
        // The level stays unknown, so its hints get an error reply.
      }
      return;
    }
    try {
      post({ type: 'hint', reqId: msg.reqId, move: hint(msg.levelId, msg.state) });
    } catch (err) {
      post({ type: 'hint', reqId: msg.reqId, move: null, error: String(err) });
    }
  };
}
