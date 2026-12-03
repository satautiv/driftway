import { describe, expect, it } from 'vitest';
import { solve, type BoardState, type CompiledLevel, type Move } from '../../src/engine';
import { GameController } from '../../src/game/controller';
import { hintFor, LocalHints, type HintSource } from '../../src/game/hints';
import type { LevelResult } from '../../src/game/types';
import { board, custom, type BoardOptions, type CellSpec } from '../helpers/board';
import { FakeView, tick } from './fakeView';

function setup(cells: Record<number, CellSpec>, opts: BoardOptions, manual = false) {
  const b = board(cells, opts);
  const view = new FakeView(manual);
  const optimal = solve(b.cl)?.optimal ?? 0;
  const hints = new LocalHints(new Map([[b.cl.id, b.cl]]));
  const game = new GameController({ view, catalogue: b.catalogue, hints });
  const results: LevelResult[] = [];
  game.events.on('complete', (r) => results.push(r));
  game.load({ cl: b.cl, packId: 't', levelNumber: 1, optimal });
  return { b, view, game, results, optimal };
}

/** A hint source that answers only when told to, like a busy worker. */
class SlowHints implements HintSource {
  private waiting: (() => void)[] = [];
  constructor(private readonly cl: CompiledLevel) {}
  prepare(): void {
    // Nothing to warm up.
  }
  hint(_id: string, state: BoardState): Promise<Move | null> {
    return new Promise((resolve) =>
      this.waiting.push(() => {
        resolve(hintFor(this.cl, state));
      }),
    );
  }
  /** Answer every pending request and let the controller react. */
  async answer(): Promise<void> {
    const w = this.waiting;
    this.waiting = [];
    w.forEach((f) => {
      f();
    });
    await tick();
  }
}

/** Boat at 8, open water everywhere else, gap at 0. Open-water tiles are interchangeable. */
/** Run one input and let its (instant) animation finish. */
async function step(f: () => void): Promise<void> {
  f();
  await tick();
}

const water = () => setup({ 8: 'sloop' }, { empty: 0, gate: 'S2' });

describe('controller: input queue', () => {
  it('runs a queued input after the animation and drops a third one', async () => {
    const s = setup({ 8: 'sloop' }, { empty: 0, gate: 'S2' }, true);
    s.game.tryMove(1, 'W'); // gap 0 → 1, animating
    s.game.tryMove(2, 'W'); // queued: gap 1 → 2
    s.game.tryMove(5, 'N'); // dropped
    expect(s.view.anims()).toHaveLength(1);
    expect(s.game.snapshot().status).toBe('animating');
    await s.view.flush();
    expect(s.view.anims()).toHaveLength(2);
    await s.view.flush();
    expect(s.view.anims()).toHaveLength(2);
    expect(s.game.snapshot().moves).toBe(2);
    expect(s.game.snapshot().status).toBe('playing');
  });
});

describe('controller: counter rules', () => {
  it('5 moves, 2 undos → 3', async () => {
    const { game } = water();
    await step(() => {
      game.tryMove(1, 'W');
    }); // gap → 1
    await step(() => {
      game.tryMove(2, 'W');
    }); // gap → 2
    await step(() => {
      game.tryMove(5, 'N');
    }); // gap → 5
    await tick();
    await step(() => {
      game.tryMove(4, 'E');
    }); // gap → 4
    await step(() => {
      game.tryMove(3, 'E');
    }); // gap → 3
    await tick();
    expect(game.moves).toBe(5);
    await step(() => {
      game.undo();
    });
    await step(() => {
      game.undo();
    });
    await tick();
    expect(game.moves).toBe(3);
    expect(game.board().indexOf(-1)).toBe(5);
  });

  it('a tile swiped straight back counts −1', async () => {
    const { game } = water();
    await step(() => {
      game.tryMove(1, 'W');
    });
    await tick();
    expect(game.moves).toBe(1);
    await step(() => {
      game.tryMove(0, 'E');
    });
    await tick();
    expect(game.moves).toBe(0);
    expect(game.snapshot().canUndo).toBe(false);
  });

  it('a longer loop back to an earlier position drops to that depth, without moving tiles', async () => {
    // Gap 0 → 1, then 1 → 2 → 5 → 4 → 1: the class key after move 5 equals the one after move 1.
    const { game, view, b } = water();
    await step(() => {
      game.tryMove(1, 'W');
    });
    await step(() => {
      game.tryMove(2, 'W');
    });
    await step(() => {
      game.tryMove(5, 'N');
    });
    await step(() => {
      game.tryMove(4, 'E');
    });
    await step(() => {
      game.tryMove(1, 'S');
    });
    await tick();
    expect(game.moves).toBe(1);
    // Only real slides were shown, never a jump back to a stored board.
    expect(view.anims().map((c) => c.op)).toEqual(['slide', 'slide', 'slide', 'slide', 'slide']);
    // The open-water tiles went round the loop, so the board differs from the depth-1 board.
    const afterLoop = game.board();
    const depth1 = b.state.slice();
    depth1[0] = depth1[1] ?? -1;
    depth1[1] = -1;
    expect(Array.from(afterLoop)).not.toEqual(Array.from(depth1));
    expect(afterLoop.indexOf(-1)).toBe(1);
    // Undo still works from the swapped board: the gap goes back to 0, counter 0.
    await step(() => {
      game.undo();
    });
    await tick();
    expect(game.moves).toBe(0);
    expect(game.board().indexOf(-1)).toBe(0);
    const last = view.anims().at(-1);
    expect(last).toMatchObject({ op: 'slide', from: 0, to: 1, dir: 'E' });
  });

  it('a loop that only swaps identical tiles cuts the counter and keeps the board', async () => {
    // Gap 0 → 1 → 4 → 3 → 0 rotates three water tiles; the class key is the start's.
    const { game, b } = setup({ 8: 'sloop' }, { empty: 0, gate: 'S2' });
    await step(() => {
      game.tryMove(1, 'W');
    });
    await step(() => {
      game.tryMove(4, 'N');
    });
    await step(() => {
      game.tryMove(3, 'E');
    });
    await step(() => {
      game.tryMove(0, 'S');
    });
    await tick();
    expect(game.moves).toBe(0);
    expect(Array.from(game.board())).not.toEqual(Array.from(b.state));
    expect(game.board().indexOf(-1)).toBe(0);
    // Undo has nothing left to take back, and the board stays as it is.
    await step(() => {
      game.undo();
    });
    await tick();
    expect(game.board().indexOf(-1)).toBe(0);
  });

  it('restart resets the counter to 0 and the board to the start', async () => {
    const { game, b, view } = water();
    await step(() => {
      game.tryMove(1, 'W');
    });
    await step(() => {
      game.tryMove(2, 'W');
    });
    await tick();
    await step(() => {
      game.restart();
    });
    await tick();
    expect(game.moves).toBe(0);
    expect(Array.from(game.board())).toEqual(Array.from(b.state));
    expect(view.calls.filter((c) => c.op === 'load')).toHaveLength(2);
  });
});

describe('controller: bump and win', () => {
  it('a blocked move bumps with the exact voxels and leaves the counter alone', async () => {
    // A tall voxel at (2,1) in cell 0 sliding S into cell 3 runs into the boom at k = 3.
    const { game, view, b } = setup({ 0: custom('2,1,2'), 4: 'sloop' }, { empty: 3, gate: 'N1' });
    await step(() => {
      game.tryMove(0, 'S');
    });
    await tick();
    expect(game.moves).toBe(0);
    const bump = view.anims()[0];
    expect(bump).toMatchObject({
      op: 'bump',
      piece: b.at(0),
      from: 0,
      dir: 'S',
      bump: {
        k: 3,
        spot: { x: 2, y: 4, layer: 2 },
        moverVoxel: { dx: 2, dy: 1, layer: 2 },
        otherPiece: b.at(4),
      },
    });
    expect(Array.from(game.board())).toEqual(Array.from(b.state));
  });

  it('a push that is not a move does nothing', async () => {
    const { game, view } = water();
    await step(() => {
      game.tryMove(4, 'E');
    }); // cell 5 is not empty
    await step(() => {
      game.tryMove(2, 'E');
    }); // off the board
    await tick();
    expect(view.anims()).toHaveLength(0);
  });

  it('detects the win and scores 3★ on an optimal solve', async () => {
    // The boat already sits in the gate cell S2.
    const { game, results, optimal } = water();
    expect(optimal).toBe(1);
    await step(() => {
      game.tapCell(8);
    });
    await tick();
    expect(results).toEqual([
      {
        levelId: expect.any(String) as string,
        moves: 1,
        optimal: 1,
        stars: 3,
        hinted: false,
        best: 1,
        newBest: true,
      },
    ]);
    expect(game.snapshot().status).toBe('complete');
    await step(() => {
      game.tryMove(7, 'W');
    }); // input after the win is ignored
    await tick();
    expect(game.moves).toBe(0);
  });

  it('restart after a win (Replay) reloads the level (#80)', async () => {
    const { game, view, b } = water();
    await step(() => {
      game.tapCell(8);
    });
    expect(game.snapshot().status).toBe('complete');
    game.restart();
    expect(game.snapshot()).toMatchObject({ status: 'playing', moves: 0 });
    expect(game.board()).toEqual(b.cl.start);
    expect(view.calls.filter((c) => c.op === 'load')).toHaveLength(2);
    // The replayed level plays and wins again.
    await step(() => {
      game.tapCell(8);
    });
    expect(game.snapshot().status).toBe('complete');
  });

  it('a level loaded during the exit animation stays playable and gets no result (#81)', async () => {
    const s = setup({ 8: 'sloop' }, { empty: 0, gate: 'S2' }, true);
    s.game.tapCell(8); // the exit starts and waits on the animation
    await tick();
    expect(s.game.snapshot().status).toBe('exiting');
    // Back + pick another level before the boat is out.
    const other = setup({ 4: 'sloop' }, { empty: 0, gate: 'N1' });
    const cl = { ...other.b.cl, id: 'other' };
    s.game.load({ cl, packId: 't', levelNumber: 2, optimal: other.optimal });
    await s.view.flush(); // the old exit animation finishes
    expect(s.game.snapshot()).toMatchObject({ status: 'playing', levelId: 'other', moves: 0 });
    expect(s.results).toEqual([]);
    // The finished level still counts, once, with its own stars.
    expect(s.game.progress.get(s.b.cl.id)).toMatchObject({ best: 1, stars: 3 });
    s.game.tryMove(1, 'W');
    await s.view.flush();
    expect(s.game.moves).toBe(1);
  });

  it('scores 1★ past ⌈1.5 × optimal⌉', async () => {
    // Boat at 4, gate N1, gap 0: optimal 3. The long way round takes the gap 0 → 3 → 6 → 7 →
    // 8 → 5 → 2 → 1, then the boat goes N and exits: 9 moves > ⌈4.5⌉.
    const s = setup({ 4: 'sloop' }, { empty: 0, gate: 'N1' });
    expect(s.optimal).toBe(3);
    await step(() => {
      s.game.tryMove(3, 'N');
    });
    await step(() => {
      s.game.tryMove(6, 'N');
    });
    await tick();
    await step(() => {
      s.game.tryMove(7, 'W');
    });
    await step(() => {
      s.game.tryMove(8, 'W');
    });
    await tick();
    await step(() => {
      s.game.tryMove(5, 'S');
    });
    await step(() => {
      s.game.tryMove(2, 'S');
    });
    await tick();
    await step(() => {
      s.game.tryMove(1, 'E');
    });
    await step(() => {
      s.game.tryMove(4, 'N');
    });
    await tick();
    expect(s.game.moves).toBe(8);
    await step(() => {
      s.game.exit();
    });
    await tick();
    expect(s.results[0]).toMatchObject({ moves: 9, optimal: 3, stars: 1 });
  });

  it('exploring with loops and undo, then solving optimally from the start, earns 3★', async () => {
    const s = setup({ 4: 'sloop' }, { empty: 0, gate: 'N1' });
    // Explore: a straight-back swipe, then the gap all the way round the outer ring (8 moves,
    // the water tiles rotate, the boat stays), then 2 moves and 2 undos.
    await step(() => {
      s.game.tryMove(1, 'W');
    });
    await step(() => {
      s.game.tryMove(0, 'E');
    });
    for (const [cell, dir] of [
      [1, 'W'],
      [2, 'W'],
      [5, 'N'],
      [8, 'N'],
      [7, 'E'],
      [6, 'E'],
      [3, 'S'],
      [0, 'S'],
    ] as const) {
      await step(() => {
        s.game.tryMove(cell, dir);
      });
    }
    expect(s.game.moves).toBe(0);
    await step(() => {
      s.game.tryMove(3, 'N');
    });
    await step(() => {
      s.game.tryMove(6, 'N');
    });
    await tick();
    await step(() => {
      s.game.undo();
    });
    await step(() => {
      s.game.undo();
    });
    await tick();
    expect(s.game.moves).toBe(0);
    // Back at depth 0: the gap is at 0 and the boat at 4 again.
    const boatCell = s.game.board().indexOf(s.b.cl.boat);
    expect(boatCell).toBe(4);
    await step(() => {
      s.game.tryMove(1, 'W');
    });
    await step(() => {
      s.game.tryMove(4, 'N');
    });
    await step(() => {
      s.game.exit();
    });
    await tick();
    expect(s.results[0]).toMatchObject({ moves: 3, stars: 3, hinted: false });
  });

  it('tap: the exit wins over a slide when both are legal (#1 item 10)', async () => {
    // Boat at the gate cell 1, gap at 0 next to it: a tap could slide it W or exit N.
    const s = setup({ 1: 'sloop' }, { empty: 0, gate: 'N1' });
    await step(() => {
      s.game.tapCell(1);
    });
    await tick();
    expect(s.view.anims()[0]).toMatchObject({ op: 'exit' });
  });

  it('arrow keys push the tile on the far side of the gap', async () => {
    const s = water();
    await step(() => {
      s.game.pushToward('W');
    }); // the tile east of the gap (cell 1) moves W
    await tick();
    expect(s.view.anims()[0]).toMatchObject({ op: 'slide', from: 1, to: 0, dir: 'W' });
    await step(() => {
      s.game.pushToward('S');
    }); // nothing north of gap 1
    await tick();
    expect(s.view.anims()).toHaveLength(1);
  });
});

describe('controller: hints', () => {
  it('a hint shows the optimal move and caps the solve at 2★', async () => {
    const s = setup({ 4: 'sloop' }, { empty: 0, gate: 'N1' });
    await step(() => {
      s.game.hint();
    });
    await tick();
    const hint = s.view.calls.find((c) => c.op === 'hint' && c.hint);
    expect(hint).toMatchObject({ hint: { cell: 1, dir: 'W', exit: false } });
    expect(s.game.snapshot().hinted).toBe(true);
    await step(() => {
      s.game.tryMove(1, 'W');
    });
    await step(() => {
      s.game.tryMove(4, 'N');
    });
    await step(() => {
      s.game.exit();
    });
    await tick();
    expect(s.results[0]).toMatchObject({ moves: 3, stars: 2, hinted: true });
  });

  it('a hint that arrives during the exit is dropped and keeps 3★ (#82)', async () => {
    const s = setup({ 8: 'sloop' }, { empty: 0, gate: 'S2' }, true);
    const slow = new SlowHints(s.b.cl);
    const game = new GameController({ view: s.view, catalogue: s.b.catalogue, hints: slow });
    const results: LevelResult[] = [];
    game.events.on('complete', (r) => results.push(r));
    game.load({ cl: s.b.cl, packId: 't', levelNumber: 1, optimal: s.optimal });
    game.hint(); // the worker is busy
    game.tapCell(8); // the boat leaves before the answer
    await tick();
    expect(game.snapshot().status).toBe('exiting');
    await slow.answer();
    await s.view.flush();
    expect(s.view.calls.some((c) => c.op === 'hint' && c.hint)).toBe(false);
    expect(results[0]).toMatchObject({ moves: 1, stars: 3, hinted: false });
  });

  it('a hint answered mid-animation keeps the queued move (#83)', async () => {
    const s = setup({ 8: 'sloop' }, { empty: 0, gate: 'S2' }, true);
    const slow = new SlowHints(s.b.cl);
    const game = new GameController({ view: s.view, catalogue: s.b.catalogue, hints: slow });
    game.load({ cl: s.b.cl, packId: 't', levelNumber: 1, optimal: s.optimal });
    game.hint(); // the worker is busy, the status stays 'playing'
    game.tryMove(1, 'W'); // slides: gap 0 → 1
    game.tryMove(2, 'W'); // queued: gap 1 → 2
    await slow.answer(); // the hint's run ends during the slide
    await s.view.flush();
    await s.view.flush();
    expect(s.view.anims()).toHaveLength(2);
    expect(game.moves).toBe(2);
    expect(game.snapshot().status).toBe('playing');
  });

  it('x-ray toggles and shows in the snapshot', () => {
    const s = water();
    s.game.toggleXray();
    expect(s.game.snapshot().xray).toBe(true);
    expect(s.view.calls.at(-1)).toEqual({ op: 'xray', on: true });
  });
});
