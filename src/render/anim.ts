// A tiny tween system (PLAN §3.4): no dependency, Promise-based, driven by the render loop.

export type Easing = (t: number) => number;

export const ease = {
  linear: (t: number) => t,
  outCubic: (t: number) => 1 - (1 - t) ** 3,
  inCubic: (t: number) => t ** 3,
  inOutSine: (t: number) => 0.5 - Math.cos(Math.PI * t) / 2,
  /** Overshoots a little, then settles: for the bump's spring back. */
  outBack: (t: number) => {
    const c = 1.4;
    return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
  },
} satisfies Record<string, Easing>;

interface Tween {
  start: number;
  duration: number;
  easing: Easing;
  update: (v: number) => void;
  resolve: () => void;
}

export class Tweens {
  private list: Tween[] = [];
  /** Multiplies every duration (test mode shortens animations). */
  constructor(private readonly timeScale = 1) {}

  /** Run `update(eased 0…1)` over `ms`; resolves after the final `update(1)`. */
  add(
    ms: number,
    update: (v: number) => void,
    easing: Easing = ease.linear,
    now = -1,
  ): Promise<void> {
    return new Promise((resolve) => {
      const duration = ms * this.timeScale;
      if (duration <= 0) {
        update(1);
        resolve();
        return;
      }
      this.list.push({ start: now, duration, easing, update, resolve });
    });
  }

  /** Wait `ms` (scaled) without animating anything. */
  wait(ms: number): Promise<void> {
    return this.add(ms, () => undefined);
  }

  get active(): boolean {
    return this.list.length > 0;
  }

  /** Advance every tween to time `now` (ms); finished tweens resolve. */
  step(now: number): void {
    const done: Tween[] = [];
    for (const tw of this.list) {
      if (tw.start < 0) tw.start = now;
      const t = Math.min(1, (now - tw.start) / tw.duration);
      tw.update(tw.easing(t));
      if (t >= 1) done.push(tw);
    }
    if (done.length === 0) return;
    this.list = this.list.filter((tw) => !done.includes(tw));
    for (const tw of done) tw.resolve();
  }

  /** Finish everything at once (level load). */
  finishAll(): void {
    const all = this.list;
    this.list = [];
    for (const tw of all) {
      tw.update(1);
      tw.resolve();
    }
  }
}
