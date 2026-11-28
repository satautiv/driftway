// Pointer input (#33): swipe, tap and camera orbit, all ending in controller intents.
// Pure classification lives in gesture.ts; this file only wires DOM events to it.
import type { Intents } from '../game/types';
import { isSwipe, isTap, swipeDir } from './gesture';
import type { ThreeBoardView } from './view';

/** Degrees of orbit per CSS pixel of horizontal drag. */
const ORBIT_DEG_PER_PX = 0.35;
const SPRING_MS = 320;

interface Down {
  id: number;
  x: number;
  y: number;
  t: number;
  cell: number;
  done: boolean;
}

export function attachPointerInput(view: ThreeBoardView, intents: Intents): () => void {
  const canvas = view.stage.renderer.domElement;
  const pointers = new Map<number, { x: number; y: number }>();
  let primary: Down | null = null;
  let orbit: { startX: number; startDeg: number } | null = null;
  let springing = false;

  const centroidX = () => {
    let sx = 0;
    for (const p of pointers.values()) sx += p.x;
    return sx / Math.max(1, pointers.size);
  };

  const startOrbit = () => {
    primary = null;
    orbit = { startX: centroidX(), startDeg: view.rig.orbit };
  };

  const springBack = () => {
    orbit = null;
    if (springing || view.rig.orbit === 0) return;
    springing = true;
    const from = view.rig.orbit;
    void view.stage.tweens
      .add(
        SPRING_MS,
        (v) => {
          view.rig.orbit = from * (1 - v);
        },
        (t) => 1 - (1 - t) ** 3,
      )
      .then(() => {
        springing = false;
      });
    view.stage.requestRender();
  };

  const onDown = (e: PointerEvent) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (e.button === 2 || pointers.size >= 2) {
      startOrbit();
      return;
    }
    if (e.button !== 0 || orbit) return;
    primary = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      t: performance.now(),
      cell: view.pickCell(e.clientX, e.clientY),
      done: false,
    };
  };

  const onMove = (e: PointerEvent) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (orbit) {
      view.rig.orbit = orbit.startDeg - (centroidX() - orbit.startX) * ORBIT_DEG_PER_PX;
      view.stage.requestRender();
      return;
    }
    const p = primary;
    if (p?.id !== e.pointerId || p.done) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (!isSwipe(dx, dy)) return;
    p.done = true;
    if (p.cell >= 0) intents.tryMove(p.cell, swipeDir(dx, dy, view.screenDirs(p.cell)));
  };

  const onUp = (e: PointerEvent) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (orbit) {
      // Single-finger input stays ignored until every finger of the gesture is up.
      if (pointers.size === 0) springBack();
      return;
    }
    const p = primary;
    if (p?.id !== e.pointerId) return;
    primary = null;
    if (p.done || p.cell < 0) return;
    if (isTap(e.clientX - p.x, e.clientY - p.y, performance.now() - p.t)) intents.tapCell(p.cell);
  };

  const onCancel = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    if (primary?.id === e.pointerId) primary = null;
    if (orbit && pointers.size === 0) springBack();
  };

  const noMenu = (e: Event) => {
    e.preventDefault();
  };

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onCancel);
  canvas.addEventListener('contextmenu', noMenu);
  return () => {
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerup', onUp);
    canvas.removeEventListener('pointercancel', onCancel);
    canvas.removeEventListener('contextmenu', noMenu);
  };
}
