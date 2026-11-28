// The ?test hooks the app exposes (src/game/types.ts → TestHooks).
import type { TestHooks } from '../src/game/types';

declare global {
  interface Window {
    __driftway?: TestHooks;
  }
}
export {};
