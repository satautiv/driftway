// The ?test hooks the app exposes (src/game/app.ts → TestHooks).
import type { TestHooks } from '../src/game/app';

declare global {
  interface Window {
    __driftway?: TestHooks;
  }
}
export {};
