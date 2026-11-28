import { describe, expect, it } from 'vitest';
import { ease, Tweens } from '../../src/render/anim';
import { cellToWorld, gateToWorld, spotToWorld, worldToCell } from '../../src/render/coords';
import { dominantAxisDir, isSwipe, isTap, swipeDir, SWIPE_PX } from '../../src/render/gesture';
import { keyAction } from '../../src/ui/keys';

describe('coords', () => {
  it('centres the 9×9 board at the origin', () => {
    expect(spotToWorld(0, 0)).toEqual({ x: -4, z: -4 });
    expect(spotToWorld(8, 8)).toEqual({ x: 4, z: 4 });
    expect(cellToWorld(4)).toEqual({ x: 0, z: 0 });
    expect(cellToWorld(0)).toEqual({ x: -3, z: -3 });
    expect(cellToWorld(5)).toEqual({ x: 3, z: 0 });
  });
  it('maps world points back to cells', () => {
    for (let c = 0; c < 9; c++) {
      const w = cellToWorld(c);
      expect(worldToCell(w.x + 1.2, w.z - 1.2)).toBe(c);
    }
    expect(worldToCell(4.6, 0)).toBe(-1);
  });
  it('puts gates on the board edge (#1 item 11)', () => {
    expect(gateToWorld('N', 0)).toEqual({ x: -3, z: -4.5 });
    expect(gateToWorld('E', 2)).toEqual({ x: 4.5, z: 3 });
  });
});

describe('tweens', () => {
  it('runs eased updates and resolves at the end', async () => {
    const tw = new Tweens();
    const seen: number[] = [];
    let done = false;
    const p = tw.add(100, (v) => seen.push(v)).then(() => (done = true));
    tw.step(0);
    tw.step(50);
    expect(done).toBe(false);
    tw.step(100);
    await p;
    expect(done).toBe(true);
    expect(seen).toEqual([0, 0.5, 1]);
    expect(tw.active).toBe(false);
  });
  it('scales durations and finishes everything on demand', async () => {
    const tw = new Tweens(0.5);
    let v = 0;
    const p = tw.add(100, (x) => (v = x));
    tw.step(0);
    tw.step(50);
    await p;
    expect(v).toBe(1);
    const q = tw.add(1000, (x) => (v = x * 2));
    tw.finishAll();
    await q;
    expect(v).toBe(2);
  });
  it('easings start at 0 and end at 1', () => {
    for (const f of Object.values(ease)) {
      expect(f(0)).toBeCloseTo(0);
      expect(f(1)).toBeCloseTo(1);
    }
  });
});

describe('gestures', () => {
  it('becomes a swipe at 12 px', () => {
    expect(SWIPE_PX).toBe(12);
    expect(isSwipe(11, 0)).toBe(false);
    expect(isSwipe(12, 0)).toBe(true);
    expect(isSwipe(9, 9)).toBe(true);
  });
  it('taps are short and still', () => {
    expect(isTap(3, 4, 120)).toBe(true);
    expect(isTap(3, 4, 400)).toBe(false);
    expect(isTap(20, 0, 50)).toBe(false);
  });
  it('takes the dominant axis', () => {
    expect(dominantAxisDir(20, 5)).toBe('E');
    expect(dominantAxisDir(-20, 15)).toBe('W');
    expect(dominantAxisDir(3, -14)).toBe('N');
    expect(dominantAxisDir(-3, 14)).toBe('S');
  });
  it('maps swipes through the camera yaw', () => {
    const axes = { N: { x: 0, y: -1 }, E: { x: 1, y: 0 }, S: { x: 0, y: 1 }, W: { x: -1, y: 0 } };
    for (const [dx, dy] of [
      [20, 5],
      [-20, 15],
      [3, -14],
      [-3, 14],
    ] as const) {
      expect(swipeDir(dx, dy, axes)).toBe(dominantAxisDir(dx, dy));
    }
    // Yawed 30°: board east points down-right on screen.
    const c = Math.cos(Math.PI / 6);
    const s = Math.sin(Math.PI / 6);
    const yawed = {
      N: { x: s, y: -c },
      E: { x: c, y: s },
      S: { x: -s, y: c },
      W: { x: -c, y: -s },
    };
    expect(swipeDir(10, 6, yawed)).toBe('E');
    expect(swipeDir(6, -10, yawed)).toBe('N');
  });
});

describe('keyboard', () => {
  it('maps arrows to pushes and letters to intents', () => {
    expect(keyAction('ArrowLeft')).toEqual({ kind: 'push', dir: 'W' });
    expect(keyAction('ArrowUp')).toEqual({ kind: 'push', dir: 'N' });
    expect(keyAction('Enter')).toEqual({ kind: 'exit' });
    expect(keyAction(' ')).toEqual({ kind: 'exit' });
    expect(keyAction('Z')).toEqual({ kind: 'undo' });
    expect(keyAction('r')).toEqual({ kind: 'restart' });
    expect(keyAction('h')).toEqual({ kind: 'hint' });
    expect(keyAction('x')).toEqual({ kind: 'xray' });
    expect(keyAction('q')).toBeNull();
    expect(keyAction('z', { ctrl: true })).toBeNull();
  });
});
