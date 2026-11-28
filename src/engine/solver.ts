// BFS solver and full-component analysis (SPEC → Engine → Solver, PLAN §1.3, #22).
//
// Speed comes from four things:
// - numeric class keys (`keyNum`) in a typed-array hash table (`KeyTable`);
// - a child key computed from its parent's key with two digit changes, no rescan;
// - per-piece sweep tables: for each piece, cell and direction, the grid indices its
//   fast-path voxels pass through at k = 1…3, built once per level;
// - one shared occupancy grid per expansion: stamp the 8 pieces, test ≤ 4 slides plus the
//   exit, then clear only the entries that were stamped.
//
// The sweep test is `slideOnGrid`'s fast path with the loop bounds precomputed, and a property
// test checks that both agree on every candidate move.
import type { CompiledLevel } from './compile';
import { KeyTable } from './hash';
import { keyNum } from './keys';
import { emptyCell, neighbour } from './moves';
import { cellX, cellY, GRID_SIZE, inGrid, spotIndex } from './occupancy';
import { DIR_VEC, DIRS, OPPOSITE, type BoardState, type Move } from './types';

/** 10^(8 − cell): the weight of a cell's digit in `keyNum`. */
const POW = [1e8, 1e7, 1e6, 1e5, 1e4, 1e3, 100, 10, 1] as const;
/** For each empty cell and slide direction (index into DIRS): the cell the piece comes from. */
const FROM = new Int8Array(36);
for (let e = 0; e < 9; e++) {
  DIRS.forEach((d, di) => (FROM[e * 4 + di] = neighbour(e, OPPOSITE[d])));
}

/** Precomputed grid indices for one level. See the file comment. */
interface Tables {
  /** stamp[p·9 + c] = [start, end) into `stampIdx`. */
  stampStart: Int32Array;
  stampIdx: Uint16Array;
  /** sweep[(p·9 + c)·4 + dir] = [start, end) into `sweepIdx`. */
  sweepStart: Int32Array;
  sweepIdx: Uint16Array;
  /** keyNum digit per piece: classId + 1. */
  digit: Int8Array;
}

const tableCache = new WeakMap<CompiledLevel, Tables>();

function tables(cl: CompiledLevel): Tables {
  const hit = tableCache.get(cl);
  if (hit) return hit;
  const n = cl.pieces.length;
  const stampStart = new Int32Array(n * 9 + 1);
  const sweepStart = new Int32Array(n * 36 + 1);
  const stamps: number[] = [];
  const sweeps: number[] = [];
  for (let p = 0; p < n; p++) {
    const fast = cl.pieces[p]?.fast ?? new Int8Array(0);
    for (let c = 0; c < 9; c++) {
      const ox = cellX(c);
      const oy = cellY(c);
      stampStart[p * 9 + c] = stamps.length;
      for (let i = 0; i < fast.length; i += 3) {
        const x = ox + (fast[i] ?? 0);
        const y = oy + (fast[i + 1] ?? 0);
        if (inGrid(x, y)) stamps.push(spotIndex(x, y, fast[i + 2] ?? 0));
      }
      DIRS.forEach((d, di) => {
        sweepStart[(p * 9 + c) * 4 + di] = sweeps.length;
        const { dx, dy } = DIR_VEC[d];
        for (let k = 1; k <= 3; k++) {
          for (let i = 0; i < fast.length; i += 3) {
            const x = ox + (fast[i] ?? 0) + k * dx;
            const y = oy + (fast[i + 1] ?? 0) + k * dy;
            if (inGrid(x, y)) sweeps.push(spotIndex(x, y, fast[i + 2] ?? 0));
          }
        }
      });
    }
  }
  stampStart[n * 9] = stamps.length;
  sweepStart[n * 36] = sweeps.length;
  const digit = new Int8Array(n);
  cl.pieces.forEach((p, i) => (digit[i] = p.classId + 1));
  const t: Tables = {
    stampStart,
    stampIdx: Uint16Array.from(stamps),
    sweepStart,
    sweepIdx: Uint16Array.from(sweeps),
    digit,
  };
  tableCache.set(cl, t);
  return t;
}

const grid = new Uint8Array(GRID_SIZE);

/** True if piece `p` in cell `c` can slide toward DIRS[di] on `grid`. */
function sweepFree(t: Tables, p: number, c: number, di: number): boolean {
  const slot = (p * 9 + c) * 4 + di;
  const end = t.sweepStart[slot + 1] ?? 0;
  const self = p + 1;
  for (let i = t.sweepStart[slot] ?? 0; i < end; i++) {
    const v = grid[t.sweepIdx[i] ?? 0] ?? 0;
    if (v !== 0 && v !== self) return false;
  }
  return true;
}

function stampAll(t: Tables, s: Int8Array, off: number, value: boolean): void {
  for (let c = 0; c < 9; c++) {
    const p = s[off + c] ?? -1;
    if (p < 0) continue;
    const a = p * 9 + c;
    const end = t.stampStart[a + 1] ?? 0;
    const id = value ? p + 1 : 0;
    for (let i = t.stampStart[a] ?? 0; i < end; i++) grid[t.stampIdx[i] ?? 0] = id;
  }
}

/** The reachable component, in BFS order from the start (node 0 = start). */
export interface Graph {
  readonly cl: CompiledLevel;
  /** Number of states (nodes). */
  readonly size: number;
  /** `keyNum` per node. */
  readonly keys: Uint32Array;
  /** One concrete board per node, 9 bytes each (piece index per cell, −1 = empty). */
  readonly states: Int8Array;
  /** adj[node·4 + dir] = the node reached by sliding a piece toward DIRS[dir], or −1. */
  readonly adj: Int32Array;
  /** 1 where the exit is legal. */
  readonly goal: Uint8Array;
  /** BFS parent of each node (−1 for the start) and the DIRS index of the slide from it. */
  readonly parent: Int32Array;
  readonly parentDir: Int8Array;
  /** Moves from the start. */
  readonly depth: Int32Array;
  /** First goal node found in BFS order, or −1. */
  readonly firstGoal: number;
  /** key → node. */
  readonly table: KeyTable;
}

function grow<T extends Int8Array | Int32Array | Uint32Array | Uint8Array>(a: T, n: number): T {
  const b = new (a.constructor as new (n: number) => T)(n);
  b.set(a);
  return b;
}

/**
 * BFS over the component that holds `start`. With `stopAtGoal`, it stops at the first state
 * where the exit is legal (enough for `solve`). Otherwise it maps the whole component.
 */
export function explore(cl: CompiledLevel, start: BoardState, stopAtGoal = false): Graph {
  const t = tables(cl);
  const table = new KeyTable(stopAtGoal ? 1024 : 4096);
  let cap = stopAtGoal ? 1024 : 4096;
  let keys = new Uint32Array(cap);
  let states = new Int8Array(cap * 9);
  let adj = new Int32Array(cap * 4);
  let goal = new Uint8Array(cap);
  let parent = new Int32Array(cap);
  let parentDir = new Int8Array(cap);
  let depth = new Int32Array(cap);

  const boat = cl.boat;
  const gateCell = cl.gateCell;
  const gateDi = DIRS.indexOf(cl.gateDir);

  let n = 1;
  keys[0] = keyNum(cl, start);
  states.set(start.subarray(0, 9), 0);
  parent[0] = -1;
  parentDir[0] = -1;
  table.setIfAbsent(keys[0], 0);
  let firstGoal = -1;

  for (let head = 0; head < n; head++) {
    const off = head * 9;
    stampAll(t, states, off, true);

    if (states[off + gateCell] === boat && sweepFree(t, boat, gateCell, gateDi)) {
      goal[head] = 1;
      if (firstGoal < 0) firstGoal = head;
    }
    if (stopAtGoal && firstGoal >= 0) {
      stampAll(t, states, off, false);
      adj.fill(-1, head * 4, n * 4);
      break;
    }

    let e = 0;
    while (states[off + e] !== -1) e++;
    const key = keys[head] ?? 0;
    const d = depth[head] ?? 0;
    for (let di = 0; di < 4; di++) {
      const from = FROM[e * 4 + di] ?? -1;
      let child = -1;
      if (from >= 0) {
        const p = states[off + from] ?? -1;
        if (sweepFree(t, p, from, di)) {
          const dig = t.digit[p] ?? 0;
          const ck = key - dig * (POW[from] ?? 0) + dig * (POW[e] ?? 0);
          child = table.setIfAbsent(ck, n);
          if (child < 0) {
            child = n++;
            if (n > cap) {
              cap *= 2;
              keys = grow(keys, cap);
              states = grow(states, cap * 9);
              adj = grow(adj, cap * 4);
              goal = grow(goal, cap);
              parent = grow(parent, cap);
              parentDir = grow(parentDir, cap);
              depth = grow(depth, cap);
            }
            keys[child] = ck;
            const co = child * 9;
            states.copyWithin(co, off, off + 9);
            states[co + e] = p;
            states[co + from] = -1;
            parent[child] = head;
            parentDir[child] = di;
            depth[child] = d + 1;
          }
        }
      }
      adj[head * 4 + di] = child;
    }
    stampAll(t, states, off, false);
  }

  return {
    cl,
    size: n,
    keys: keys.subarray(0, n),
    states: states.subarray(0, n * 9),
    adj: adj.subarray(0, n * 4),
    goal: goal.subarray(0, n),
    parent: parent.subarray(0, n),
    parentDir: parentDir.subarray(0, n),
    depth: depth.subarray(0, n),
    firstGoal,
    table,
  };
}

/** The slide that moves the board from `node` toward DIRS[di]. */
function slideAt(g: Graph, node: number, di: number): Move {
  let e = 0;
  while (g.states[node * 9 + e] !== -1) e++;
  return { kind: 'slide', cell: FROM[e * 4 + di] ?? -1, dir: DIRS[di] ?? 'N' };
}

/** A concrete board for `node` (a fresh copy). */
export function stateOf(g: Graph, node: number): BoardState {
  return g.states.slice(node * 9, node * 9 + 9);
}

export interface Solution {
  /** Minimum number of moves, the exit included. */
  optimal: number;
  /** The moves, ending with `{ kind: 'exit' }`. */
  path: Move[];
}

/**
 * Shortest solution from `start`, or null if the exit can't be reached. BFS stops at the
 * first state where the exit is legal; `optimal` = its depth + 1.
 */
export function solve(cl: CompiledLevel, start: BoardState = cl.start): Solution | null {
  const g = explore(cl, start, true);
  if (g.firstGoal < 0) return null;
  const path: Move[] = [{ kind: 'exit' }];
  for (let v = g.firstGoal; v > 0; v = g.parent[v] ?? 0) {
    path.push(slideAt(g, g.parent[v] ?? 0, g.parentDir[v] ?? 0));
  }
  path.reverse();
  return { optimal: path.length, path };
}

export interface Analysis {
  readonly graph: Graph;
  /** States in the component. */
  readonly size: number;
  /** Goal states (exit legal) in the component. */
  readonly goals: number;
  /**
   * Slides from each node to the nearest goal state (the exit not counted), so optimal from
   * a node = dist + 1. All −1 when the component has no goal.
   */
  readonly dist: Int32Array;
  /** Largest `dist` in the component (−1 with no goal). */
  readonly maxDist: number;
  /** Nodes at `maxDist`, in BFS order. */
  readonly farthest: readonly number[];
  /** Legal slides per node (the exit not counted). */
  readonly degree: Uint8Array;
  /** Nodes with ≤ 1 legal slide (#1 item 5). */
  readonly deadEnds: number;
  /** Mean legal slides per node. */
  readonly branching: number;
  /**
   * Share of candidate slides (a tile next to the gap) that collide, over the component:
   * 0 when the collision rules never matter, as on a board of open water.
   */
  readonly blockedShare: number;
  /** Nodes per `dist` value: histogram[d] = how many states are d slides from a goal. */
  readonly histogram: readonly number[];
}

/**
 * Explore the whole component of `start`, then run a multi-source BFS from every goal state
 * over the same (undirected, since moves are reversible) graph.
 */
export function analyse(cl: CompiledLevel, start: BoardState = cl.start): Analysis {
  const g = explore(cl, start, false);
  const n = g.size;
  const dist = new Int32Array(n).fill(-1);
  const degree = new Uint8Array(n);
  const queue = new Int32Array(n);
  let qn = 0;
  let deadEnds = 0;
  let edges = 0;
  let candidates = 0;
  for (let v = 0; v < n; v++) {
    let e = 0;
    while (g.states[v * 9 + e] !== -1) e++;
    for (let di = 0; di < 4; di++) if ((FROM[e * 4 + di] ?? -1) >= 0) candidates++;
    let deg = 0;
    for (let di = 0; di < 4; di++) if ((g.adj[v * 4 + di] ?? -1) >= 0) deg++;
    degree[v] = deg;
    edges += deg;
    if (deg <= 1) deadEnds++;
    if (g.goal[v]) {
      dist[v] = 0;
      queue[qn++] = v;
    }
  }
  const goals = qn;
  for (let qh = 0; qh < qn; qh++) {
    const v = queue[qh] ?? 0;
    const dv = (dist[v] ?? 0) + 1;
    for (let di = 0; di < 4; di++) {
      const w = g.adj[v * 4 + di] ?? -1;
      if (w >= 0 && dist[w] === -1) {
        dist[w] = dv;
        queue[qn++] = w;
      }
    }
  }
  let maxDist = -1;
  const histogram: number[] = [];
  for (let v = 0; v < n; v++) {
    const d = dist[v] ?? -1;
    if (d > maxDist) maxDist = d;
    if (d >= 0) histogram[d] = (histogram[d] ?? 0) + 1;
  }
  const farthest: number[] = [];
  if (maxDist >= 0) for (let v = 0; v < n; v++) if (dist[v] === maxDist) farthest.push(v);
  return {
    graph: g,
    size: n,
    goals,
    dist,
    maxDist,
    farthest,
    degree,
    deadEnds,
    branching: n > 0 ? edges / n : 0,
    blockedShare: candidates > 0 ? 1 - edges / candidates : 0,
    histogram: Array.from(histogram, (h) => h),
  };
}

/** Node of `state` in the analysed component, or −1. */
export function nodeOf(an: Analysis, state: BoardState): number {
  return an.graph.table.get(keyNum(an.graph.cl, state));
}

/** Optimal moves (exit included) from `state`, or null if it can't win or isn't in the component. */
export function optimalFrom(an: Analysis, state: BoardState): number | null {
  const v = nodeOf(an, state);
  const d = v < 0 ? -1 : (an.dist[v] ?? -1);
  return d < 0 ? null : d + 1;
}

/**
 * First move of an optimal solution from `state` (the exit when it is legal), or null.
 * Ties go to the first direction in N, E, S, W order. The move is in `state`'s cells, so
 * it applies to the player's board even when identical tiles sit in swapped cells.
 */
export function hintMove(an: Analysis, state: BoardState): Move | null {
  const v = nodeOf(an, state);
  const d = v < 0 ? -1 : (an.dist[v] ?? -1);
  if (d < 0) return null;
  if (d === 0) return { kind: 'exit' };
  const e = emptyCell(state);
  for (let di = 0; di < 4; di++) {
    const w = an.graph.adj[v * 4 + di] ?? -1;
    if (w >= 0 && an.dist[w] === d - 1) {
      return { kind: 'slide', cell: FROM[e * 4 + di] ?? -1, dir: DIRS[di] ?? 'N' };
    }
  }
  return null;
}

/** An optimal solution from `node`, following `hintMove` greedily. */
export function pathFrom(an: Analysis, node: number): Move[] | null {
  let d = an.dist[node] ?? -1;
  if (d < 0) return null;
  const path: Move[] = [];
  let v = node;
  while (d > 0) {
    let next = -1;
    for (let di = 0; di < 4 && next < 0; di++) {
      const w = an.graph.adj[v * 4 + di] ?? -1;
      if (w >= 0 && an.dist[w] === d - 1) {
        path.push(slideAt(an.graph, v, di));
        next = w;
      }
    }
    v = next;
    d--;
  }
  path.push({ kind: 'exit' });
  return path;
}

/**
 * Trap score of `node` as a start (#1 item 5): 0.5 × the share of the component's states with
 * ≤ 1 legal slide + 0.5 × the share of the node's legal first slides that lead away from the
 * goal (to a larger `dist`). In 0…1.
 */
export function trapScore(an: Analysis, node: number): number {
  const d = an.dist[node] ?? -1;
  let moves = 0;
  let away = 0;
  for (let di = 0; di < 4; di++) {
    const w = an.graph.adj[node * 4 + di] ?? -1;
    if (w < 0) continue;
    moves++;
    if ((an.dist[w] ?? -1) > d) away++;
  }
  const dead = an.size > 0 ? an.deadEnds / an.size : 0;
  return 0.5 * dead + 0.5 * (moves > 0 ? away / moves : 0);
}

const distanceCache = new WeakMap<CompiledLevel, Analysis>();

/**
 * Per-level memo for runtime hints (SPEC: "cache solved distances per level in memory"). The
 * analysis covers the start's component, which is every board a player can reach.
 */
export function cachedAnalysis(cl: CompiledLevel): Analysis {
  let an = distanceCache.get(cl);
  if (!an) {
    an = analyse(cl, cl.start);
    distanceCache.set(cl, an);
  }
  return an;
}

/** Drop the memo for a level (tests, or after the catalogue changes). */
export function forgetAnalysis(cl: CompiledLevel): void {
  distanceCache.delete(cl);
}
