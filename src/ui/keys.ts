// Keyboard → intent mapping (SPEC → Input; #1 item 10), as a pure function.
import type { Dir, Intents } from '../game/types';

export type KeyAction =
  | { kind: 'push'; dir: Dir }
  | { kind: 'exit' }
  | { kind: 'undo' }
  | { kind: 'restart' }
  | { kind: 'hint' }
  | { kind: 'xray' };

const ARROWS: Readonly<Record<string, Dir>> = {
  ArrowUp: 'N',
  ArrowRight: 'E',
  ArrowDown: 'S',
  ArrowLeft: 'W',
};

/**
 * An arrow moves the tile on the opposite side of the empty cell in the arrow's direction
 * (classic sliding puzzle). Enter/Space = exit, Z = undo, R = restart, H = hint, X = x-ray.
 * Keys with Ctrl/Meta/Alt are left to the browser.
 */
export function keyAction(
  key: string,
  mods: { ctrl?: boolean; meta?: boolean; alt?: boolean } = {},
): KeyAction | null {
  if (mods.ctrl || mods.meta || mods.alt) return null;
  const dir = ARROWS[key];
  if (dir) return { kind: 'push', dir };
  switch (key.length === 1 ? key.toLowerCase() : key) {
    case 'Enter':
    case ' ':
      return { kind: 'exit' };
    case 'z':
      return { kind: 'undo' };
    case 'r':
      return { kind: 'restart' };
    case 'h':
      return { kind: 'hint' };
    case 'x':
      return { kind: 'xray' };
    default:
      return null;
  }
}

export function runKeyAction(a: KeyAction, intents: Intents): void {
  switch (a.kind) {
    case 'push':
      intents.pushToward(a.dir);
      return;
    case 'exit':
      intents.exit();
      return;
    case 'undo':
      intents.undo();
      return;
    case 'restart':
      intents.restart();
      return;
    case 'hint':
      intents.hint();
      return;
    case 'xray':
      intents.toggleXray();
      return;
  }
}
