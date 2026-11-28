// A fake BoardView that records calls. With `manual`, every animation waits until `flush()`.
import type { BoardView, BumpInfo, Dir, HintSnapshot } from '../../src/game/types';

export type Call =
  | { op: 'load'; levelId: string }
  | { op: 'slide'; piece: number; from: number; to: number; dir: Dir }
  | { op: 'bump'; piece: number; from: number; dir: Dir; bump: BumpInfo }
  | { op: 'exit'; piece: number; dir: Dir }
  | { op: 'hint'; hint: HintSnapshot | null }
  | { op: 'xray'; on: boolean };

export class FakeView implements BoardView {
  calls: Call[] = [];
  private pending: (() => void)[] = [];
  constructor(private readonly manual = false) {}

  private wait(): Promise<void> {
    if (!this.manual) return Promise.resolve();
    return new Promise((r) => this.pending.push(r));
  }
  /** Resolve every pending animation and let the controller's continuations run. */
  async flush(): Promise<void> {
    const p = this.pending;
    this.pending = [];
    p.forEach((r) => {
      r();
    });
    for (let i = 0; i < 10; i++) await Promise.resolve();
  }
  get waiting(): number {
    return this.pending.length;
  }
  anims(): Call[] {
    return this.calls.filter((c) => c.op === 'slide' || c.op === 'bump' || c.op === 'exit');
  }

  load(board: { levelId: string }): void {
    this.calls.push({ op: 'load', levelId: board.levelId });
  }
  playSlide(piece: number, from: number, to: number, dir: Dir): Promise<void> {
    this.calls.push({ op: 'slide', piece, from, to, dir });
    return this.wait();
  }
  playBump(piece: number, from: number, dir: Dir, bump: BumpInfo): Promise<void> {
    this.calls.push({ op: 'bump', piece, from, dir, bump });
    return this.wait();
  }
  playExit(piece: number, dir: Dir): Promise<void> {
    this.calls.push({ op: 'exit', piece, dir });
    return this.wait();
  }
  showHint(hint: HintSnapshot | null): void {
    this.calls.push({ op: 'hint', hint });
  }
  setXray(on: boolean): void {
    this.calls.push({ op: 'xray', on });
  }
}

/** Let queued promise continuations run. */
export async function tick(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}
