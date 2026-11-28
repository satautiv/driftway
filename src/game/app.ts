// Wires engine state, the three.js view, the DOM UI and input together (PLAN §3.1).
import { solve, type CompiledLevel } from '../engine';
import { attachPointerInput, ThreeBoardView } from '../render';
import { createUi, keyAction, runKeyAction } from '../ui';
import { GameController } from './controller';
import { WorkerHints } from './hintWorkerClient';
import { LocalHints, type HintSource } from './hints';
import { allLevels, catalogue, compiledLevel, levelById, PACK_NAMES, packs } from './levels';
import type { AppIntents, Dir, GameSnapshot, PackSummary } from './types';

export interface AppFlags {
  /** `?debug`: voxel overlay, spot grid, fps readout. */
  debug: boolean;
  /** `?test`: short animations, no reduced-motion detection, `window.__driftway`. */
  test: boolean;
  /** `?level=p1-05`: open that level directly. */
  level: string | null;
}

export function readFlags(search: string): AppFlags {
  const q = new URLSearchParams(search);
  return { debug: q.has('debug'), test: q.has('test'), level: q.get('level') };
}

/** Read-only hooks for the Playwright smoke test (`?test` only). */
export interface TestHooks {
  snapshot(): GameSnapshot;
  board(): number[];
  /** A visible screen point (CSS px) on a cell's tile, for taps. */
  cellScreen(cell: number): { x: number; y: number };
  /** The boat's cell, the exit direction, and a board direction's unit vector on screen. */
  boatCell(): number;
  gateDir(): Dir;
  screenDir(cell: number, dir: Dir): { x: number; y: number };
  /** Optimal solution from the start, as moves. */
  solution(levelId: string): ({ kind: 'slide'; cell: number; dir: Dir } | { kind: 'exit' })[];
}

declare global {
  interface Window {
    __driftway?: TestHooks;
  }
}

export function startApp(root: HTMLElement, flags: AppFlags): void {
  const boardEl = document.createElement('div');
  boardEl.id = 'board';
  const uiEl = document.createElement('div');
  uiEl.id = 'ui';
  root.append(boardEl, uiEl);

  const reduced = !flags.test && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const view = new ThreeBoardView(boardEl, {
    debug: flags.debug,
    reducedMotion: reduced,
    timeScale: flags.test ? 0.1 : 1,
  });

  let hints: HintSource;
  try {
    hints = new WorkerHints(levelById);
  } catch {
    const map = new Map<string, CompiledLevel>();
    for (const l of allLevels) {
      const cl = compiledLevel(l.id);
      if (cl) map.set(l.id, cl);
    }
    hints = new LocalHints(map);
  }
  const game = new GameController({ view, catalogue, hints });

  const packSummaries = (): PackSummary[] =>
    packs.map((p) => ({
      id: p.id,
      name: PACK_NAMES[p.id] ?? p.id,
      levels: p.levels.map((l, i) => {
        const prog = game.progress.get(l.id);
        return {
          id: l.id,
          number: i + 1,
          optimal: l.optimal,
          best: prog?.best ?? null,
          stars: prog?.stars ?? 0,
        };
      }),
    }));

  const play = (id: string): void => {
    const cl = compiledLevel(id);
    const lv = levelById(id);
    if (!cl || !lv) return;
    const pack = packs.find((p) => p.id === lv.pack);
    game.load({
      cl,
      packId: lv.pack,
      levelNumber: (pack?.levels.findIndex((l) => l.id === id) ?? 0) + 1,
      optimal: lv.optimal,
    });
  };

  const app: AppIntents = {
    tryMove: (c, d) => {
      game.tryMove(c, d);
    },
    tapCell: (c) => {
      game.tapCell(c);
    },
    pushToward: (d) => {
      game.pushToward(d);
    },
    exit: () => {
      game.exit();
    },
    undo: () => {
      game.undo();
    },
    restart: () => {
      game.restart();
    },
    hint: () => {
      game.hint();
    },
    toggleXray: () => {
      game.toggleXray();
    },
    packs: packSummaries,
    play,
    nextLevel: (id) => {
      const i = allLevels.findIndex((l) => l.id === id);
      return allLevels[i + 1]?.id ?? null;
    },
  };

  const ui = createUi(uiEl, app);
  game.events.on('change', (s) => {
    ui.update(s);
  });
  game.events.on('complete', (r) => {
    ui.complete(r);
  });
  attachPointerInput(view, {
    ...app,
    // Board input only counts while a level is on screen and no dialog covers it.
    tryMove: (c, d) => {
      if (ui.playing()) game.tryMove(c, d);
    },
    tapCell: (c) => {
      if (ui.playing()) game.tapCell(c);
    },
  });

  window.addEventListener('keydown', (e) => {
    if (!ui.playing() || ui.play.dialog.open) return;
    const a = keyAction(e.key, { ctrl: e.ctrlKey, meta: e.metaKey, alt: e.altKey });
    if (!a) return;
    // Stops Enter/Space from also clicking a focused HUD button.
    e.preventDefault();
    runKeyAction(a, app);
  });

  // Fit the board between the HUD bars.
  const fit = () => {
    if (ui.playing()) view.setInsets(ui.play.top.offsetHeight, ui.play.bottom.offsetHeight);
  };
  const ro = new ResizeObserver(fit);
  ro.observe(ui.play.top);
  ro.observe(ui.play.bottom);
  ui.router.onChange = fit;

  if (flags.test) {
    window.__driftway = Object.freeze({
      snapshot: () => game.snapshot(),
      board: () => Array.from(game.board()),
      cellScreen: (cell: number) => view.visiblePoint(cell),
      boatCell: () => {
        const cl = compiledLevel(game.snapshot().levelId);
        return cl ? game.board().indexOf(cl.boat) : -1;
      },
      gateDir: () => compiledLevel(game.snapshot().levelId)?.gateDir ?? 'N',
      screenDir: (cell: number, dir: Dir) => {
        const v = view.screenDirs(cell)[dir];
        const len = Math.hypot(v.x, v.y) || 1;
        return { x: v.x / len, y: v.y / len };
      },
      solution: (id: string) => {
        const cl = compiledLevel(id);
        if (!cl) return [];
        return solveForTest(cl);
      },
    });
  }

  const deep = flags.level && levelById(flags.level) ? flags.level : null;
  if (deep) ui.openLevel(deep);
  root.dataset.ready = 'true';
}

/** The smoke test reads the known solution from the solver at test time (#37). */
function solveForTest(cl: CompiledLevel): ReturnType<TestHooks['solution']> {
  return solve(cl)?.path ?? [];
}
