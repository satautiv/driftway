// Level complete (#35): stars, moves vs best, and Next / Replay / Levels.
import type { AppIntents, LevelResult } from '../game/types';
import { button, h, starRow } from './dom';
import { t } from './i18n';

export class CompleteDialog {
  readonly el = h('div', {
    class: 'dialog-backdrop',
    'data-testid': 'complete-dialog',
    role: 'dialog',
    'aria-modal': 'true',
  });
  private result: LevelResult | null = null;

  constructor(
    private readonly app: AppIntents,
    private readonly onLevels: () => void,
  ) {
    this.el.hidden = true;
  }

  show(r: LevelResult): void {
    this.result = r;
    const next = this.app.nextLevel(r.levelId);
    const card = h('div', { class: 'dialog' });
    const stars = starRow(r.stars, t('stars.label', { n: r.stars }));
    stars.dataset.testid = 'complete-stars';
    card.append(
      h('h2', {}, next ? t('complete.title') : t('complete.packDone')),
      stars,
      h(
        'p',
        { class: 'result', 'data-testid': 'complete-moves' },
        t('complete.moves', { moves: r.moves, best: r.best, optimal: r.optimal }),
      ),
    );
    if (r.hinted) card.append(h('p', { class: 'note' }, t('complete.hinted')));
    const row = h('div', { class: 'dialog-buttons' });
    row.append(
      button(t('complete.levels'), 'btn-levels', () => {
        this.onLevels();
      }),
      button(t('complete.replay'), 'btn-replay', () => {
        this.app.restart();
      }),
    );
    if (next) {
      row.append(
        button(
          t('complete.next'),
          'btn-next',
          () => {
            this.app.play(next);
          },
          'btn primary',
        ),
      );
    }
    card.append(row);
    this.el.replaceChildren(card);
    this.el.hidden = false;
    // Stars pop in one by one (the full celebration is #41).
    stars.querySelectorAll('.star').forEach((s, i) => {
      (s as HTMLElement).style.animationDelay = `${String(150 + i * 180)}ms`;
    });
    row.querySelector<HTMLButtonElement>('.primary')?.focus();
  }

  hide(): void {
    this.el.hidden = true;
    this.result = null;
  }

  get open(): LevelResult | null {
    return this.result;
  }
}
