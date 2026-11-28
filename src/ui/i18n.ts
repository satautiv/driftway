// Translation stub (#44 replaces it with the real layer). Every UI string goes through t().
const en = {
  'app.title': 'Driftway',
  'levels.title': 'Choose a level',
  'levels.level': 'Level {n}',
  'hud.back': 'Back',
  'hud.level': 'Level {n}',
  'hud.moves': 'Moves',
  'hud.best': 'Best',
  'hud.target': 'Goal',
  'hud.undo': 'Undo',
  'hud.restart': 'Restart',
  'hud.hint': 'Hint',
  'hud.xray': 'X-ray',
  'hud.keys': 'Arrows move · Enter sails out · Z undo · R restart · H hint · X x-ray',
  'complete.title': 'Free sailing!',
  'complete.moves': '{moves} moves · best {best} · shortest {optimal}',
  'complete.hinted': 'Solved with a hint: 3 stars need a solve without help.',
  'complete.next': 'Next',
  'complete.replay': 'Replay',
  'complete.levels': 'Levels',
  'complete.packDone': 'Pack complete!',
  'stars.label': '{n} of 3 stars',
} as const;

export type TextKey = keyof typeof en;

export function t(key: TextKey, params: Readonly<Record<string, string | number>> = {}): string {
  return en[key].replace(/\{(\w+)\}/g, (_, k: string) => String(params[k] ?? `{${k}}`));
}
