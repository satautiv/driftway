// Solver Web Worker (#36): runs the full analysis off the main thread, once per level, then
// answers hints in O(neighbours). Messages are plain JSON.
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
  | { type: 'hint'; reqId: number; move: Move | null };

const catalogue = loadCatalogue(catalogueJson);
const levels = new Map<string, CompiledLevel>();
const ready = new Set<string>();

function post(msg: WorkerResponse): void {
  (self as unknown as { postMessage(m: WorkerResponse): void }).postMessage(msg);
}

/** Analyse (and cache) a level; a no-op once done. */
function warm(cl: CompiledLevel): void {
  if (ready.has(cl.id)) return;
  const t0 = performance.now();
  hintFor(cl, cl.start);
  ready.add(cl.id);
  post({ type: 'ready', levelId: cl.id, ms: performance.now() - t0 });
}

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const msg = e.data;
  if (msg.type === 'load') {
    const level = loadLevel(msg.level);
    let cl = levels.get(level.id);
    if (!cl) {
      cl = compileLevel(level, catalogue);
      levels.set(level.id, cl);
    }
    // Analyse in idle time right after the load, so the first hint is instant.
    const target = cl;
    setTimeout(() => {
      warm(target);
    }, 0);
    return;
  }
  const cl = levels.get(msg.levelId);
  if (!cl) {
    post({ type: 'hint', reqId: msg.reqId, move: null });
    return;
  }
  const state = Int8Array.from(msg.state);
  // The cached analysis covers every reachable board. If it isn't built yet, an
  // early-exit BFS from this board answers faster than the full analysis.
  const move = ready.has(cl.id) ? hintFor(cl, state) : (solve(cl, state)?.path[0] ?? null);
  post({ type: 'hint', reqId: msg.reqId, move });
};
