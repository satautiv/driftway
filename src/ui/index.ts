// DOM screens over the canvas: level select, play HUD, complete dialog (#35).
import type { AppIntents, GameSnapshot, LevelResult } from '../game/types';
import { PlayScreen } from './hud';
import { LevelSelect } from './levelSelect';
import { Router } from './router';
import './styles.css';

export { keyAction, runKeyAction } from './keys';
export { Router } from './router';

export interface Ui {
  router: Router;
  play: PlayScreen;
  levels: LevelSelect;
  update(s: GameSnapshot): void;
  complete(r: LevelResult): void;
  /** Open a level's play screen (from the level grid or a deep link). */
  openLevel(id: string): void;
  /** True while a level is on screen (keyboard input goes to the game). */
  playing(): boolean;
}

export function createUi(root: HTMLElement, app: AppIntents, opts: { history?: boolean } = {}): Ui {
  const router = new Router(root, { history: opts.history ?? true });
  const openLevel = (id: string) => {
    app.play(id);
    if (router.top?.id !== 'play') router.push(play);
  };
  const levels = new LevelSelect(app, openLevel);
  const play = new PlayScreen(
    app,
    () => router.back(),
    () => router.back(),
  );
  router.push(levels);
  return {
    router,
    play,
    levels,
    update: (s) => {
      play.update(s);
    },
    complete: (r) => {
      play.complete(r);
    },
    openLevel,
    playing: () => router.top?.id === 'play',
  };
}
