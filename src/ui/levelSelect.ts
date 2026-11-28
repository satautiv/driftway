// Level select (#35): numbered lily pads with 0–3 stars; the next unsolved level glows.
// Every level is open in M3; pack unlocks arrive with the save system (#50).
import type { AppIntents, PackSummary } from '../game/types';
import { button, h, starRow } from './dom';
import { t } from './i18n';
import type { Screen } from './router';

export class LevelSelect implements Screen {
  readonly id = 'levels';
  readonly el = h('section', { class: 'screen levels', 'data-testid': 'screen-levels' });
  private packId: string;

  constructor(
    private readonly app: AppIntents,
    private readonly onPick: (levelId: string) => void,
  ) {
    this.packId = app.packs()[0]?.id ?? '';
  }

  /** The level that glows: the first one without stars. */
  static nextUnsolved(pack: PackSummary): string | null {
    return pack.levels.find((l) => l.stars === 0)?.id ?? null;
  }

  show(): void {
    this.render();
  }

  selectPack(id: string): void {
    this.packId = id;
    this.render();
  }

  private render(): void {
    const packs = this.app.packs();
    const pack = packs.find((p) => p.id === this.packId) ?? packs[0];
    this.el.replaceChildren();
    const header = h('header', { class: 'levels-header' }, h('h1', {}, t('app.title')));
    const tabs = h('nav', { class: 'pack-tabs', role: 'tablist' });
    for (const p of packs) {
      const earned = p.levels.reduce((s, l) => s + l.stars, 0);
      const tab = button(
        `${p.name} · ${String(earned)}/${String(p.levels.length * 3)}★`,
        `pack-${p.id}`,
        () => {
          this.selectPack(p.id);
        },
        p.id === pack?.id ? 'tab on' : 'tab',
      );
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', String(p.id === pack?.id));
      tabs.append(tab);
    }
    header.append(tabs);
    this.el.append(header);
    if (!pack) return;
    const next = LevelSelect.nextUnsolved(pack);
    const grid = h('div', { class: 'pad-grid' });
    for (const l of pack.levels) {
      const pad = button(
        '',
        `level-${l.id}`,
        () => {
          this.onPick(l.id);
        },
        l.id === next ? 'pad next' : 'pad',
      );
      pad.setAttribute('aria-label', t('levels.level', { n: l.number }));
      pad.append(
        h('span', { class: 'pad-num' }, String(l.number)),
        starRow(l.stars, t('stars.label', { n: l.stars })),
      );
      grid.append(pad);
    }
    this.el.append(grid);
  }
}
