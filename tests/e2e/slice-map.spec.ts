import { test, expect, type Page } from '@playwright/test';

const VIEWPORTS = [
  { width: 640, height: 360 },
  { width: 844, height: 390 },
  { width: 1280, height: 720 },
  { width: 390, height: 844 },
  { width: 1024, height: 768 },
] as const;
// The theme setting and the device scheme, crossed so the setting must win.
const MODES = [
  { name: 'follow-light', theme: 'follow', scheme: 'light', expected: 'light' },
  { name: 'follow-dark', theme: 'follow', scheme: 'dark', expected: 'dark' },
  { name: 'set-light', theme: 'light', scheme: 'dark', expected: 'light' },
  { name: 'set-dark', theme: 'dark', scheme: 'light', expected: 'dark' },
] as const;
const URL = '/?slice=1&seed=7';
const STATE_WORDS = { done: '完成', current: '目前', next: '可選', locked: '未解鎖', skipped: '沒走' } as const;
const STATE_MARKS = { done: 'check', current: 'ring', next: 'dashed', locked: 'lock', skipped: 'skip' } as const;
type State = keyof typeof STATE_WORDS;

async function useSettings(page: Page, theme: string) {
  await page.addInitScript((value) => {
    localStorage.setItem('zhuyin-spire-slice-settings-v1', JSON.stringify({ theme: value, pencil: 'on' }));
  }, theme);
}

/**
 * Build a saved run in the page with the real VS-03 functions (served by the dev
 * server), as a player would reach it: win the first fight with correct answers.
 */
async function seedRun(page: Page, plan: 'fork' | 'forkFight' | 'faint') {
  await page.evaluate(async (plan) => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const run = await load('/src/slice/run/run.ts');
    const save = await load('/src/slice/run/save.ts');
    const s = run.createSliceRun(plan === 'faint' ? 2 : 1);
    run.startRun(s);
    run.chooseNode(s, 'slimePair');
    if (plan === 'faint') {
      // As in the VS-03 unit test: one HP and no cards played.
      s.combat.heroHp = 1;
      for (let i = 0; s.phase === 'fight' && i < 50; i++) run.endTurn(s);
    }
    for (let i = 0; s.phase === 'fight' && i < 200; i++) {
      const c = s.combat;
      const card = c.hand.find((x: { defId: string }) => x.defId === 'bo' && c.energy >= 1);
      if (card) {
        const prompt = run.playCard(s, card.uid);
        run.answerCast(s, prompt.answerTokens);
      } else {
        run.endTurn(s);
      }
    }
    if (plan === 'faint') {
      if (s.phase !== 'end') throw Error('seed run did not end');
    } else {
      if (s.phase !== 'reward') throw Error('seed run did not win');
      run.pickReward(s, 'skip');
      if (plan === 'forkFight') run.chooseNode(s, 'swarmFodder');
    }
    if (!save.saveSliceRun(s)) throw Error('seed run did not save');
  }, plan);
}

async function tabTo(page: Page, name: string) {
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => {
      const e = document.activeElement as HTMLElement | null;
      return e?.getAttribute('aria-label') ?? e?.textContent?.trim() ?? '';
    });
    if (focused === name) return;
  }
  throw Error(`Tab never reached ${name}`);
}

async function expectFocusRing(page: Page) {
  const ring = await page.evaluate(() => {
    const s = getComputedStyle(document.activeElement!);
    return { style: s.outlineStyle, width: parseFloat(s.outlineWidth) };
  });
  expect(ring.style).not.toBe('none');
  expect(ring.width).toBeGreaterThanOrEqual(3);
}

/** Horizontal overflow, nodes outside the viewport, and overlapping boxes. */
async function layoutProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const problems: string[] = [];
    const root = document.documentElement;
    const vw = root.clientWidth;
    if (root.scrollWidth > vw) problems.push(`scrollWidth ${root.scrollWidth} > ${vw}`);
    const sel = '#slice-root :is(button, label, h1:not(:has(.slice-title-mark)), .slice-title-mark text, h2, header > p, figure, .slice-node-kind, .slice-node-name, .slice-node-state)';
    const els = [...document.querySelectorAll<HTMLElement>(sel)].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden';
    });
    const name = (e: Element) => `${e.tagName.toLowerCase()}.${e.className}「${(e.textContent ?? '').trim().slice(0, 12)}」`;
    for (const node of document.querySelectorAll('.slice-node')) {
      const r = node.getBoundingClientRect();
      if (r.left < 0 || r.right > vw) problems.push(`${name(node)} outside viewport`);
    }
    for (let i = 0; i < els.length; i++) {
      for (let j = i + 1; j < els.length; j++) {
        const a = els[i]!;
        const b = els[j]!;
        if (a.contains(b) || b.contains(a)) continue;
        const p = a.getBoundingClientRect();
        const q = b.getBoundingClientRect();
        const overlap = Math.min(p.right, q.right) - Math.max(p.left, q.left) > 0.5 &&
          Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 0.5;
        if (overlap) problems.push(`${name(a)} overlaps ${name(b)}`);
      }
    }
    return problems;
  });
}


/** Visible encounter names are at least 14px; when hidden, the aria-label still names them. */
async function expectEncounterNames(page: Page) {
  const report = await page.evaluate(() => {
    return [...document.querySelectorAll<HTMLElement>('.slice-node')].map((node) => {
      const name = node.querySelector<HTMLElement>('.slice-node-name');
      const label = node.getAttribute('aria-label') ?? '';
      if (!name) return { id: node.dataset.node, hasName: false, label, hidden: true, font: 0 };
      const r = name.getBoundingClientRect();
      const cs = getComputedStyle(name);
      const hidden = cs.display === 'none' || cs.visibility === 'hidden' || r.width === 0 || r.height === 0;
      return { id: node.dataset.node, hasName: true, text: name.textContent ?? '', label, hidden, font: parseFloat(cs.fontSize) };
    });
  });
  for (const row of report) {
    if (!row.hasName) continue;
    if (!row.hidden) expect(row.font, `${row.id} font`).toBeGreaterThanOrEqual(14);
    expect(row.label, `${row.id} aria-label`).toContain(row.text ?? '');
  }
}

async function expectNode(page: Page, id: string, state: State) {
  const node = page.locator(`[data-node="${id}"]`);
  await expect(node).toHaveAttribute('data-state', state);
  await expect(node.locator('.slice-node-state')).toHaveText(STATE_WORDS[state]);
  await expect(node).toHaveAttribute('aria-label', new RegExp(`，${STATE_WORDS[state]}$`));
  await expect(node.locator(`[data-mark="${STATE_MARKS[state]}"]`)).toHaveCount(1);
}

test('keyboard only: title → map → stub fight → map → title, with visible focus', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(URL);
  await expect(page.locator('#slice-root').getByRole('button', { name: '開始爬塔' })).toBeVisible();
  await tabTo(page, '開始爬塔');
  await expectFocusRing(page);
  await page.keyboard.press('Enter');
  const heading = page.locator('h2');
  await expect(heading).toHaveText('選一個地方出發');
  await expect(heading).toBeFocused();
  await tabTo(page, '回到標題');
  await expectFocusRing(page);
  await tabTo(page, '戰鬥 史萊姆雙人組，可選');
  await expectFocusRing(page);
  await page.keyboard.press('Space');
  await expect(heading).toHaveText('戰鬥還沒做好');
  await expect(heading).toBeFocused();
  await tabTo(page, '回到地圖');
  await expectFocusRing(page);
  await page.keyboard.press('Enter');
  await expect(heading).toHaveText('選一個地方出發');
  await tabTo(page, '回到標題');
  await page.keyboard.press('Enter');
  await expect(page.locator('h1')).toBeFocused();
  await expect(page.locator('#slice-root').getByRole('button', { name: '繼續爬塔' })).toBeVisible();
});

test('arrow keys move between the two fork choices', async ({ page }) => {
  await page.goto(URL);
  await seedRun(page, 'fork');
  await page.reload();
  await page.locator('#slice-root').getByRole('button', { name: '繼續爬塔' }).click();
  await tabTo(page, '戰鬥 蝠與黏液，可選');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('[data-node="tankFodder"]')).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('[data-node="swarmFodder"]')).toBeFocused();
});

for (const viewport of VIEWPORTS) {
  for (const mode of MODES) {
    test(`fits without overlap at ${viewport.width}x${viewport.height} ${mode.name}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ colorScheme: mode.scheme });
      await useSettings(page, mode.theme);
      await page.goto(URL);
      await expect(page.locator('html')).toHaveAttribute('data-theme', mode.expected);
      await expect(page.locator('#slice-root').getByRole('button', { name: '開始爬塔' })).toBeVisible();
      expect(await layoutProblems(page), 'title').toEqual([]);
      await page.locator('#slice-root').getByRole('button', { name: '開始爬塔' }).click();
      await expect(page.locator('.slice-node')).toHaveCount(6);
      expect(await layoutProblems(page), 'map').toEqual([]);
      await expectEncounterNames(page);
      await page.locator('[data-node="slimePair"]').click();
      await expect(page.locator('h2')).toHaveText('戰鬥還沒做好');
      expect(await layoutProblems(page), 'fight stub').toEqual([]);
    });
  }
}

test('node states are told apart without colour', async ({ page }) => {
  await page.goto(URL);
  await page.locator('#slice-root').getByRole('button', { name: '開始爬塔' }).click();
  await expectNode(page, 'slimePair', 'next');
  await expectNode(page, 'swarmFodder', 'locked');
  await expectNode(page, 'boss', 'locked');
  await page.locator('[data-node="slimePair"]').click();
  await expectNode(page, 'slimePair', 'current');
  await expect(page.locator('[data-node="slimePair"] [data-mark="pin"]')).toHaveCount(1);

  await seedRun(page, 'fork');
  await page.goto(URL);
  await page.locator('#slice-root').getByRole('button', { name: '繼續爬塔' }).click();
  await page.emulateMedia({ forcedColors: 'none' });
  await page.addStyleTag({ content: 'html{filter:grayscale(1)}' });
  const expected: Record<string, State> = { slimePair: 'done', swarmFodder: 'next', tankFodder: 'next', slimeTriple: 'locked' };
  for (const [id, state] of Object.entries(expected)) {
    await expectNode(page, id, state);
    await expect(page.locator(`[data-node="${id}"] .slice-node-state`)).toBeVisible();
  }
  // Only pickable nodes are in the Tab order; the rest are announced as unavailable.
  await expect(page.locator('[data-node="slimePair"]')).toHaveAttribute('aria-disabled', 'true');
  await expect(page.locator('[data-node="swarmFodder"]')).not.toHaveAttribute('aria-disabled', 'true');
});

test('the untaken fork branch is marked 沒走 and stays readable without colour', async ({ page }) => {
  await page.goto(URL);
  await seedRun(page, 'forkFight');
  await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const run = await load('/src/slice/run/run.ts');
    const save = await load('/src/slice/run/save.ts');
    const s = save.loadSliceRun();
    for (let i = 0; s.phase === 'fight' && i < 200; i++) {
      const c = s.combat;
      const card = c.hand.find((x: { defId: string }) => x.defId === 'bo' && c.energy >= 1);
      if (card) {
        const prompt = run.playCard(s, card.uid);
        run.answerCast(s, prompt.answerTokens);
      } else {
        run.endTurn(s);
      }
    }
    if (s.phase !== 'reward') throw Error('fork fight did not finish');
    run.pickReward(s, 'skip');
    if (!save.saveSliceRun(s)) throw Error('did not save');
  });
  await page.goto(URL);
  await page.locator('#slice-root').getByRole('button', { name: '繼續爬塔' }).click();
  await page.emulateMedia({ forcedColors: 'none' });
  await page.addStyleTag({ content: 'html{filter:grayscale(1)}' });
  await expectNode(page, 'swarmFodder', 'done');
  await expectNode(page, 'tankFodder', 'skipped');
  await expect(page.locator('[data-node="tankFodder"] .slice-node-state')).toBeVisible();
  await expect(page.locator('[data-node="tankFodder"]')).toHaveAttribute('aria-label', /，沒走$/);
});


test('a saved run continues where it was; an ended run offers a new start', async ({ page }) => {
  await page.goto(URL);
  await seedRun(page, 'fork');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('zhuyin-spire-slice-run-v1')!) as { step: number; hp: number; maxHp: number });
  expect(saved.step).toBe(1);
  await page.reload();
  await expect(page.locator('#slice-root').getByRole('button', { name: '繼續爬塔' })).toBeVisible();
  await expect(page.locator('#slice-root').getByRole('button', { name: '新遊戲' })).toBeVisible();
  await expect(page.locator('#slice-root').getByRole('button', { name: '開始爬塔', exact: true })).toHaveCount(0);
  await page.locator('#slice-root').getByRole('button', { name: '繼續爬塔' }).click();
  await expectNode(page, 'slimePair', 'done');
  await expectNode(page, 'swarmFodder', 'next');
  await expect(page.locator('.slice-hp-value')).toHaveText(`${saved.hp} / ${saved.maxHp}`);

  await page.locator('#slice-root').getByRole('button', { name: '回到標題' }).click();
  await page.locator('#slice-root').getByRole('button', { name: '新遊戲' }).click();
  await expectNode(page, 'slimePair', 'next');
  await expect(page.locator('.slice-hp-value')).toHaveText('40 / 40');

  // A saved fight reopens the stub; leaving restores the map before the fight.
  await seedRun(page, 'forkFight');
  await page.goto(URL);
  await page.locator('#slice-root').getByRole('button', { name: '繼續爬塔' }).click();
  await expectNode(page, 'swarmFodder', 'current');
  await expectNode(page, 'tankFodder', 'locked');
  await page.locator('#slice-root').getByRole('button', { name: '回到地圖' }).click();
  await expectNode(page, 'swarmFodder', 'next');
  await page.reload();
  await page.locator('#slice-root').getByRole('button', { name: '繼續爬塔' }).click();
  await expectNode(page, 'tankFodder', 'next');

  await seedRun(page, 'faint');
  await page.goto(URL);
  await expect(page.locator('#slice-root').getByRole('button', { name: '開始爬塔' })).toBeVisible();
  await expect(page.locator('#slice-root').getByRole('button', { name: '繼續爬塔' })).toHaveCount(0);
});

test('glyphs and numbers are real, unfiltered text', async ({ page }) => {
  await page.goto(URL);
  const noFilter = (selector: string) => page.locator(selector).first().evaluate((e) => {
    const filters: string[] = [];
    for (let n: Element | null = e; n; n = n.parentElement) filters.push(getComputedStyle(n).filter);
    return filters.every((f) => f === 'none');
  });
  for (const pencil of ['開', '關']) {
    await page.getByLabel(pencil, { exact: true }).check();
    expect((await page.locator('#slice-root text').allTextContents()).join(' ')).toContain('注音之塔');
    await expect(page.locator('[data-slot="title-mark"] text')).toHaveText('注音之塔');
    expect(await noFilter('[data-slot="title-mark"] text')).toBe(true);
  }
  await page.locator('#slice-root').getByRole('button', { name: '開始爬塔' }).click();
  await expect(page.locator('.slice-hp-value')).toHaveText('40 / 40');
  const text = await page.locator('#slice-root button, #slice-root .slice-hp').allTextContents();
  expect(text.join(' ')).toContain('40 / 40');
  expect(await noFilter('.slice-hp-value')).toBe(true);
  expect(await noFilter('.slice-node-name')).toBe(true);
});

test('slice storage keys use the slice prefix', async ({ page, browser }) => {
  await page.goto(URL);
  await page.locator('#slice-root').getByRole('button', { name: '開始爬塔' }).click();
  await page.locator('[data-node="slimePair"]').click();
  await page.locator('#slice-root').getByRole('button', { name: '回到地圖' }).click();
  await page.locator('#slice-root').getByRole('button', { name: '回到標題' }).click();
  await page.getByLabel('🌙 深色').check();
  // The hidden shipped game may write its own keys; compare with a flag-off baseline.
  const baselineCtx = await browser.newContext();
  const base = await baselineCtx.newPage();
  await base.goto('/');
  await expect(base.locator('#app')).toContainText('注音之塔');
  const baseline = await base.evaluate(() => Object.keys(localStorage));
  await baselineCtx.close();
  const keys = await page.evaluate(() => Object.keys(localStorage));
  expect(keys).toContain('zhuyin-spire-slice-run-v1');
  expect(keys.filter((k) => !baseline.includes(k)).every((k) => k.startsWith('zhuyin-spire-slice-'))).toBe(true);
});

test('screenshots for review (only with SHOTS_DIR)', async ({ page }) => {
  const dir = process.env.SHOTS_DIR;
  test.skip(!dir, 'set SHOTS_DIR to save screenshots');
  for (const [suffix, viewport] of [['', { width: 1280, height: 720 }], ['-portrait', { width: 390, height: 844 }]] as const) {
    for (const theme of ['light', 'dark'] as const) {
      await page.setViewportSize(viewport);
      await page.goto(URL);
      await page.evaluate((value) => {
        localStorage.setItem('zhuyin-spire-slice-settings-v1', JSON.stringify({ theme: value, pencil: 'on' }));
        localStorage.removeItem('zhuyin-spire-slice-run-v1');
      }, theme);
      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await expect(page.locator('#slice-root').getByRole('button', { name: '開始爬塔' })).toBeVisible();
      await page.screenshot({ path: `${dir}/title-${theme}${suffix}.png` });
      await page.locator('#slice-root').getByRole('button', { name: '開始爬塔' }).click();
      await expect(page.locator('.slice-node')).toHaveCount(6);
      await page.screenshot({ path: `${dir}/map-${theme}${suffix}.png` });
    }
  }
});
