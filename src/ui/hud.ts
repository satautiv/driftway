// The play screen's HUD (#35): top bar (back, level, moves, goal, best) and bottom bar
// (undo, restart, hint, x-ray). It renders from GameSnapshot and only sends intents.
import type { AppIntents, GameSnapshot, LevelResult } from '../game/types';
import { CompleteDialog } from './completeDialog';
import { button, h } from './dom';
import { t } from './i18n';
import type { Screen } from './router';

export class PlayScreen implements Screen {
  readonly id = 'play';
  readonly el = h('section', { class: 'screen play', 'data-testid': 'screen-play' });
  readonly top = h('header', { class: 'bar top' });
  readonly bottom = h('footer', { class: 'bar bottom' });
  private readonly level = h('div', { class: 'hud-level', 'data-testid': 'hud-level' });
  private readonly moves = h('span', { class: 'num', 'data-testid': 'hud-moves' }, '0');
  private readonly goal = h('span', { class: 'num', 'data-testid': 'hud-goal' }, '–');
  private readonly best = h('span', { class: 'num', 'data-testid': 'hud-best' }, '–');
  private readonly undoBtn: HTMLButtonElement;
  private readonly xrayBtn: HTMLButtonElement;
  private readonly hintBtn: HTMLButtonElement;
  readonly dialog: CompleteDialog;

  constructor(app: AppIntents, onBack: () => void, onLevels: () => void) {
    const stat = (label: string, el: HTMLElement) =>
      h('div', { class: 'stat' }, h('span', { class: 'label' }, label), el);
    this.top.append(
      button('‹', 'btn-back', onBack, 'btn icon back'),
      this.level,
      h(
        'div',
        { class: 'stats' },
        stat(t('hud.moves'), this.moves),
        stat(t('hud.target'), this.goal),
        stat(t('hud.best'), this.best),
      ),
    );
    this.undoBtn = button(t('hud.undo'), 'btn-undo', () => {
      app.undo();
    });
    this.hintBtn = button(t('hud.hint'), 'btn-hint', () => {
      app.hint();
    });
    this.xrayBtn = button(t('hud.xray'), 'btn-xray', () => {
      app.toggleXray();
    });
    this.bottom.append(
      this.undoBtn,
      button(t('hud.restart'), 'btn-restart', () => {
        app.restart();
      }),
      this.hintBtn,
      this.xrayBtn,
    );
    const keys = h('div', { class: 'keys-help' }, t('hud.keys'));
    this.dialog = new CompleteDialog(app, onLevels);
    this.el.append(this.top, this.bottom, keys, this.dialog.el);
  }

  update(s: GameSnapshot): void {
    this.level.textContent = t('hud.level', { n: s.levelNumber });
    this.moves.textContent = String(s.moves);
    this.goal.textContent = String(s.optimal);
    this.best.textContent = s.best === null ? '–' : String(s.best);
    this.undoBtn.disabled = !s.canUndo;
    this.xrayBtn.classList.toggle('on', s.xray);
    this.xrayBtn.setAttribute('aria-pressed', String(s.xray));
    this.hintBtn.classList.toggle('used', s.hinted);
    this.el.dataset.status = s.status;
    if (s.status !== 'complete') this.dialog.hide();
  }

  complete(r: LevelResult): void {
    this.dialog.show(r);
  }

  hide(): void {
    this.dialog.hide();
  }
}
