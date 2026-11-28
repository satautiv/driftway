// Level generator (SPEC → Level generator, #25, #26, #28).
//
// Per slot: sample layouts from per-attempt seeds, reject bad ones, analyse the component,
// choose a start, grade it, drop near-duplicates, and keep the best of a few candidates.
// A level is rebuilt from its `seed` and `optimal` alone (plus `tutorial.step`), see
// `rebuildLevel`.
import {
  analyse,
  hashSeed,
  pathFrom,
  randInt,
  stateOf,
  trapScore,
  type Analysis,
  type Catalogue,
  type Level,
  type PieceType,
} from '../engine';
import { DuplicateFilter } from './dedupe';
import type { PackConfig } from './packs';
import { sampleLayout, type Layout, type RejectReason } from './sample';
import { tutorialSpec, type TutorialSpec } from './tutorials';

/**
 * Candidates compared per band slot. The one where the collision rules matter most (highest
 * `Analysis.blockedShare`) wins, so boards of mostly free tiles lose to boards with real
 * blockers.
 */
export const CANDIDATES_PER_SLOT = 6;
/** Start states tested per optimal value when searching for a tutorial. */
const TUTORIAL_NODES = 400;

export interface GenOptions {
  /** Pack seed (default: the pack config's recorded seed). */
  seed?: number;
  /** Levels to make (default: the pack config's count). */
  count?: number;
  /** Use this predicate for every slot instead of the pack's slots. */
  require?: string;
  /** Give up after this many layouts per slot. */
  maxAttempts?: number;
  /** Called after each accepted level. */
  onLevel?: (level: Level, slot: number) => void;
}

export interface GenResult {
  levels: Level[];
  /** Rejections by reason, over all attempts. */
  rejects: Partial<Record<RejectReason, number>>;
  attempts: number;
}

const round3 = (x: number) => Math.round(x * 1000) / 1000;

/** Optimal targets for `n` band slots, spread evenly over the band. */
export function bandTargets(band: readonly [number, number], n: number): number[] {
  const [lo, hi] = band;
  if (n <= 1) return [hi];
  return Array.from({ length: n }, (_, i) => lo + Math.round((i * (hi - lo)) / (n - 1)));
}

/** The level for start `node` of an analysed layout, with stable key order. */
/** A generated level plus the layout score used to compare candidates. */
export interface Built {
  level: Level;
  /** `Analysis.blockedShare` of the layout's component. */
  blocked: number;
}

function levelAt(
  pack: PackConfig,
  layout: Layout,
  an: Analysis,
  node: number,
  tutorial?: Level['tutorial'],
): Built {
  const state = stateOf(an.graph, node);
  const pieces: Level['pieces'] = [];
  for (let c = 0; c < 9; c++) {
    const p = state[c] ?? -1;
    const src = layout.level.pieces[p];
    if (p >= 0 && src) pieces.push({ type: src.type, rot: src.rot, cell: c });
  }
  const optimal = (an.dist[node] ?? 0) + 1;
  const trap = round3(trapScore(an, node));
  const level: Level = {
    id: '',
    pack: pack.id,
    pieces,
    gate: { ...layout.level.gate },
    optimal,
    seed: layout.level.seed ?? 0,
    grade: round3(optimal + 10 * trap),
    trap,
  };
  if (tutorial) level.tutorial = tutorial;
  return { level, blocked: an.blockedShare };
}

/**
 * A start from `nodes`, chosen with the layout's seeded PRNG. Not the highest trap score:
 * that always put the gap in the centre cell, since the trap formula rewards more first moves.
 */
function pickStart(layout: Layout, nodes: readonly number[]): number {
  return nodes[randInt(layout.rng, nodes.length)] ?? -1;
}

/**
 * A band (or hardest) level from one seed, or why it fails. Mode `band`: a start whose
 * optimal is exactly `target` (BFS layers are contiguous, so any value up to the component's
 * maximum exists). Mode `hardest`: the farthest state, kept only if it lands in the band.
 */
export function buildLevel(
  pack: PackConfig,
  catalogue: Catalogue,
  seed: number,
  target: number,
): Built | RejectReason {
  const layout = sampleLayout(pack, catalogue, seed);
  if ('reject' in layout) return layout.reject;
  const an = analyse(layout.cl);
  if (an.goals === 0) return 'unsolvable';
  let nodes: number[];
  if (pack.mode === 'hardest') {
    const opt = an.maxDist + 1;
    if (opt < pack.band[0] || opt > pack.band[1]) return 'band';
    nodes = [...an.farthest];
  } else {
    if (target < pack.band[0] || target > pack.band[1] || target - 1 > an.maxDist) return 'band';
    nodes = [];
    for (let v = 0; v < an.size; v++) if (an.dist[v] === target - 1) nodes.push(v);
  }
  return levelAt(pack, layout, an, pickStart(layout, nodes));
}

/** A tutorial level from one seed: the first start (by trap) that satisfies `spec`. */
export function buildTutorial(
  pack: PackConfig,
  catalogue: Catalogue,
  seed: number,
  spec: TutorialSpec,
  optimals: readonly number[] = spec.optimal,
): Built | RejectReason {
  const layout = sampleLayout(pack, catalogue, seed);
  if ('reject' in layout) return layout.reject;
  const an = analyse(layout.cl);
  if (an.goals === 0) return 'unsolvable';
  const types = new Map<string, PieceType>(catalogue.map((t) => [t.id, t]));
  for (const opt of optimals) {
    const nodes: number[] = [];
    for (let v = 0; v < an.size; v++) if (an.dist[v] === opt - 1) nodes.push(v);
    // Seeded shuffle, so the gap isn't always in the same cell (see pickStart).
    for (let i = nodes.length - 1; i > 0; i--) {
      const j = randInt(layout.rng, i + 1);
      [nodes[i], nodes[j]] = [nodes[j] ?? 0, nodes[i] ?? 0];
    }
    for (const v of nodes.slice(0, TUTORIAL_NODES)) {
      const path = pathFrom(an, v);
      if (!path) continue;
      const info = spec.test({ cl: layout.cl, types, start: stateOf(an.graph, v), path });
      if (info) return levelAt(pack, layout, an, v, info);
    }
  }
  return 'tutorial';
}

/** Rebuild a committed level from its seed (and optimal / tutorial step). */
export function rebuildLevel(
  pack: PackConfig,
  catalogue: Catalogue,
  level: Level,
): Level | RejectReason {
  const seed = level.seed ?? 0;
  const out = level.tutorial
    ? buildTutorial(
        pack,
        catalogue,
        seed,
        tutorialSpec(`tutorial-${String(level.tutorial.step)}`),
        [level.optimal],
      )
    : buildLevel(pack, catalogue, seed, level.optimal);
  if (typeof out === 'string') return out;
  out.level.id = level.id;
  return out.level;
}

type Slot = { kind: 'band'; target: number } | { kind: 'tutorial'; spec: TutorialSpec };

/** Generate a whole pack. Deterministic for a given pack config, catalogue and seed. */
export function generatePack(
  pack: PackConfig,
  catalogue: Catalogue,
  opts: GenOptions = {},
): GenResult {
  const packSeed = opts.seed ?? pack.seed;
  const count = opts.count ?? pack.count;
  const maxAttempts = opts.maxAttempts ?? 5000;
  const slots: Slot[] = [];
  if (opts.require !== undefined) {
    const spec = tutorialSpec(opts.require);
    for (let i = 0; i < count; i++) slots.push({ kind: 'tutorial', spec });
  } else {
    const tutorials = pack.tutorials.slice(0, count);
    for (const t of tutorials) slots.push({ kind: 'tutorial', spec: tutorialSpec(t) });
    for (const target of bandTargets(pack.band, count - tutorials.length)) {
      slots.push({ kind: 'band', target });
    }
  }

  const dup = new DuplicateFilter();
  const rejects: GenResult['rejects'] = {};
  const reject = (r: RejectReason) => (rejects[r] = (rejects[r] ?? 0) + 1);
  // Mix the pack id in, so two packs with the same seed never share layout seeds.
  let idHash = 0x811c9dc5;
  for (const ch of pack.id) idHash = Math.imul(idHash ^ ch.charCodeAt(0), 0x01000193) >>> 0;
  const base = hashSeed(packSeed, idHash);
  let attempt = 0;
  const pinned: Level[] = [];
  const graded: Level[] = [];

  slots.forEach((slot, i) => {
    const want = slot.kind === 'band' ? CANDIDATES_PER_SLOT : 1;
    const found: Built[] = [];
    for (let tries = 0; found.length < want && tries < maxAttempts; tries++) {
      const seed = hashSeed(base, ++attempt);
      const r =
        slot.kind === 'band'
          ? buildLevel(pack, catalogue, seed, slot.target)
          : buildTutorial(pack, catalogue, seed, slot.spec);
      if (typeof r === 'string') {
        reject(r);
        continue;
      }
      if (
        dup.check(r.level, catalogue) ||
        found.some((f) => dup.sameAs(f.level, r.level, catalogue))
      ) {
        reject('duplicate');
        continue;
      }
      found.push(r);
    }
    if (found.length === 0) {
      throw new Error(
        `pack ${pack.id}: slot ${String(i + 1)} found no level in ${String(maxAttempts)} attempts`,
      );
    }
    const best = found.reduce((a, b) => (b.blocked > a.blocked ? b : a)).level;
    dup.add(best, catalogue);
    (slot.kind === 'tutorial' && opts.require === undefined ? pinned : graded).push(best);
    opts.onLevel?.(best, i);
  });

  graded.sort(
    (a, b) =>
      (a.grade ?? 0) - (b.grade ?? 0) || a.optimal - b.optimal || (a.seed ?? 0) - (b.seed ?? 0),
  );
  const levels = [...pinned, ...graded];
  levels.forEach((l, i) => (l.id = `${pack.id}-${String(i + 1).padStart(2, '0')}`));
  return { levels, rejects, attempts: attempt };
}
