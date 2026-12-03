// SPEC → Testing → Web smoke test (#37): load the build, open pack 1 level 1, play the known
// solution by keyboard, and expect the complete dialog with 3 stars.
import { expect, test, type Page } from '@playwright/test';

const ARROW = { N: 'ArrowUp', E: 'ArrowRight', S: 'ArrowDown', W: 'ArrowLeft' } as const;

async function openLevel(page: Page, id: string): Promise<void> {
  await page.goto('./?test');
  await expect(page.getByTestId('screen-levels')).toBeVisible();
  await page.getByTestId(`level-${id}`).click();
  await expect(page.getByTestId('screen-play')).toBeVisible();
  await expect(page.getByTestId('hud-moves')).toHaveText('0');
}

async function waitIdle(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const s = window.__driftway?.snapshot().status;
    return s === 'playing' || s === 'complete';
  });
}

test('p1-01: the known solution by keyboard earns 3 stars', async ({ page }) => {
  await openLevel(page, 'p1-01');
  const solution = await page.evaluate(() => window.__driftway?.solution('p1-01') ?? []);
  expect(solution.length).toBeGreaterThan(0);
  for (const move of solution) {
    await page.keyboard.press(move.kind === 'exit' ? 'Enter' : ARROW[move.dir]);
    await waitIdle(page);
  }
  const dialog = page.getByTestId('complete-dialog');
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId('complete-stars')).toHaveAttribute('data-stars', '3');
  await expect(page.getByTestId('complete-moves')).toContainText(
    `${String(solution.length)} moves`,
  );
  // Next leads straight into level 2.
  await page.getByTestId('btn-next').click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('hud-level')).toHaveText('Level 2');
});

test('repeated hints free their arrows (#86)', async ({ page }) => {
  await openLevel(page, 'p1-05');
  const geometries = () => page.evaluate(() => window.__driftway?.gpuMemory().geometries ?? -1);
  await page.waitForTimeout(300); // the board's first frames
  const base = await geometries();
  expect(base).toBeGreaterThan(0);
  await page.keyboard.press('h');
  await page.waitForFunction(() => window.__driftway?.snapshot().hinted === true);
  // One arrow on screen = one geometry more than the board alone.
  await expect.poll(geometries).toBe(base + 1);
  // Each hint replaces the arrow with a new one, and the old one must be freed. Wait long
  // enough for every arrow to be drawn (an arrow never drawn never reaches the GPU). The
  // count can dip by one between two arrows, so wait for it to settle: a leak only grows it.
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('h');
    await page.waitForTimeout(300);
  }
  await expect.poll(geometries).toBe(base + 1);
});

test('Replay in the complete dialog restarts the level (#80)', async ({ page }) => {
  await openLevel(page, 'p1-01');
  const solution = await page.evaluate(() => window.__driftway?.solution('p1-01') ?? []);
  for (const move of solution) {
    await page.keyboard.press(move.kind === 'exit' ? 'Enter' : ARROW[move.dir]);
    await waitIdle(page);
  }
  const dialog = page.getByTestId('complete-dialog');
  await expect(dialog).toBeVisible();
  await page.getByTestId('btn-replay').click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('hud-level')).toHaveText('Level 1');
  await expect(page.getByTestId('hud-moves')).toHaveText('0');
  expect(await page.evaluate(() => window.__driftway?.snapshot().status)).toBe('playing');
});

test('a blocked move bumps without changing the move counter', async ({ page }) => {
  // In p1-04's start the tile below the gap can't slide up: a tall voxel hits at k = 1.
  await openLevel(page, 'p1-04');
  const before = await page.evaluate(() => window.__driftway?.board());
  await page.keyboard.press('ArrowUp');
  await page
    .waitForFunction(() => window.__driftway?.snapshot().status === 'animating')
    .catch(() => undefined);
  await waitIdle(page);
  await expect(page.getByTestId('hud-moves')).toHaveText('0');
  expect(await page.evaluate(() => window.__driftway?.board())).toEqual(before);
  await expect(page.getByTestId('btn-undo')).toBeDisabled();
});

test('pointer: p1-01 by taps (phone) or swipes (desktop)', async ({ page, isMobile }) => {
  await openLevel(page, 'p1-01');
  const solution = await page.evaluate(() => window.__driftway?.solution('p1-01') ?? []);
  for (const move of solution) {
    // The exit is a tap/swipe on the boat in the gate cell.
    const cell =
      move.kind === 'slide'
        ? move.cell
        : await page.evaluate(() => {
            const s = window.__driftway;
            return s ? s.boatCell() : -1;
          });
    const p = await page.evaluate((c) => window.__driftway?.cellScreen(c), cell);
    if (!p) throw new Error('no cell position');
    if (isMobile) {
      await page.touchscreen.tap(p.x, p.y);
    } else {
      const dir =
        move.kind === 'slide'
          ? move.dir
          : await page.evaluate(() => window.__driftway?.gateDir() ?? 'N');
      const v = await page.evaluate(({ c, d }) => window.__driftway?.screenDir(c, d), {
        c: cell,
        d: dir,
      });
      if (!v) throw new Error('no screen dir');
      await page.mouse.move(p.x, p.y);
      await page.mouse.down();
      await page.mouse.move(p.x + v.x * 40, p.y + v.y * 40, { steps: 4 });
      await page.mouse.up();
    }
    await waitIdle(page);
  }
  await expect(page.getByTestId('complete-dialog')).toBeVisible();
  await expect(page.getByTestId('complete-stars')).toHaveAttribute('data-stars', '3');
});

test('pack 1 start to finish: every level through Next', async ({ page, isMobile }) => {
  test.setTimeout(120_000);
  await openLevel(page, 'p1-01');
  for (let n = 1; n <= 20; n++) {
    const id = `p1-${String(n).padStart(2, '0')}`;
    await expect(page.getByTestId('hud-level')).toHaveText(`Level ${String(n)}`);
    const solution = await page.evaluate((lid) => window.__driftway?.solution(lid) ?? [], id);
    for (const move of solution) {
      if (isMobile) {
        const cell =
          move.kind === 'slide'
            ? move.cell
            : await page.evaluate(() => window.__driftway?.boatCell() ?? -1);
        const p = await page.evaluate((c) => window.__driftway?.cellScreen(c), cell);
        if (!p) throw new Error('no cell position');
        await page.touchscreen.tap(p.x, p.y);
      } else {
        await page.keyboard.press(move.kind === 'exit' ? 'Enter' : ARROW[move.dir]);
      }
      await waitIdle(page);
    }
    await expect(page.getByTestId('complete-dialog')).toBeVisible();
    await expect(page.getByTestId('complete-stars')).toHaveAttribute('data-stars', '3');
    await page.getByTestId('btn-next').click();
  }
  // After p1-20, Next leads into pack 2.
  await expect(page.getByTestId('hud-level')).toHaveText('Level 1');
  await page.getByTestId('btn-back').click();
  await expect(page.getByTestId('screen-levels')).toBeVisible();
});

test('a hint comes from the solver worker and caps the solve at 2 stars', async ({ page }) => {
  await openLevel(page, 'p1-05');
  await page.keyboard.press('h');
  // `hinted` turns on only once the worker has answered (production worker bundling).
  await page.waitForFunction(() => window.__driftway?.snapshot().hinted === true);
  await expect(page.getByTestId('btn-hint')).toHaveClass(/used/);
  const solution = await page.evaluate(() => window.__driftway?.solution('p1-05') ?? []);
  for (const move of solution) {
    await page.keyboard.press(move.kind === 'exit' ? 'Enter' : ARROW[move.dir]);
    await waitIdle(page);
  }
  await expect(page.getByTestId('complete-dialog')).toBeVisible();
  await expect(page.getByTestId('complete-stars')).toHaveAttribute('data-stars', '2');
});
