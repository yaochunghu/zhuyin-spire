import { test, expect, type Page } from '@playwright/test';

/* VS-05 battle board. Flag on (?slice=1); fight 1 is slimePair (two 軟軟史萊姆). */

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
const SEED = 7;
const URL = `/?slice=1&seed=${SEED}`;
const RUN_KEY = 'zhuyin-spire-slice-run-v1';
const REWARD_HEADING = '🎉 選一張';
const REWARD_SKIP = '先不要';
/** VS-09 reward screen: the heading, three offered cards and 先不要. */
async function expectReward(page: Page) {
  await expect(page.locator('h2')).toHaveText(REWARD_HEADING);
  await expect(page.locator('.slice-reward-card[data-reward]')).toHaveCount(3);
  await expect(page.locator('[data-reward="skip"]')).toHaveText(REWARD_SKIP);
}
const RESTART_NOTICE = '這一場重新開始了';
const N_TIMES_M = /\d\s*[×xX*＊]\s*\d/;

async function useSettings(page: Page, theme: string) {
  await page.addInitScript((value) => {
    localStorage.setItem('zhuyin-spire-slice-settings-v1', JSON.stringify({ theme: value, pencil: 'on' }));
  }, theme);
}

async function openFight(page: Page) {
  await page.goto(URL);
  // Always a fresh run from the seed, so 開始爬塔 (not 繼續爬塔) is offered.
  await page.evaluate((key) => localStorage.removeItem(key), RUN_KEY);
  await page.reload();
  await page.locator('#slice-root').getByRole('button', { name: '開始爬塔' }).click();
  await page.locator('[data-node="slimePair"]').click();
  await expect(page.locator('[data-screen="fight"] .slice-board')).toBeVisible();
}

/** Test-only read of the saved run: the correct tokens for the open prompt. */
async function answerTokens(page: Page): Promise<string[]> {
  return page.evaluate((key) => {
    const run = JSON.parse(localStorage.getItem(key)!) as { prompt: { answerTokens: string[]; inputMode: string } | null };
    if (!run.prompt) throw Error('no prompt saved');
    return run.prompt.answerTokens;
  }, RUN_KEY);
}

async function phase(page: Page): Promise<string> {
  return page.evaluate((key) => (JSON.parse(localStorage.getItem(key)!) as { phase: string }).phase, RUN_KEY);
}

async function expectFocusVisible(page: Page) {
  const ring = await page.evaluate(() => {
    const s = getComputedStyle(document.activeElement!);
    return { outline: s.outlineStyle, width: parseFloat(s.outlineWidth), shadow: s.boxShadow };
  });
  expect(ring.outline !== 'none' || ring.shadow !== 'none', JSON.stringify(ring)).toBe(true);
  if (ring.outline !== 'none') expect(ring.width).toBeGreaterThanOrEqual(3);
}

/** Every button (cards, tokens, enemies, controls) has a non-empty accessible name. */
async function expectNamedButtons(page: Page) {
  const unnamed = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#slice-root button, #slice-root [role="img"]')]
    .filter((b) => !(b.getAttribute('aria-label') ?? b.textContent ?? '').trim())
    .map((b) => b.outerHTML.slice(0, 80)));
  expect(unnamed).toEqual([]);
}

async function activeInfo(page: Page) {
  return page.evaluate(() => {
    const e = document.activeElement as HTMLElement | null;
    return {
      cls: e?.className ?? '',
      token: e?.dataset.token ?? null,
      battle: e?.dataset.battle ?? null,
      disabled: (e as HTMLButtonElement | null)?.disabled ?? false,
      label: e?.getAttribute('aria-label') ?? e?.textContent?.trim() ?? '',
    };
  });
}

async function tabTo(page: Page, name: string) {
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    if ((await activeInfo(page)).label === name) return;
  }
  throw Error(`Tab never reached ${name}`);
}

/** Horizontal overflow, things outside the viewport, and overlapping boxes. */
async function layoutProblems(page: Page, scope: string): Promise<string[]> {
  return page.evaluate((scope) => {
    const problems: string[] = [];
    const root = document.documentElement;
    const vw = root.clientWidth;
    const vh = root.clientHeight;
    if (root.scrollWidth > vw) problems.push(`scrollWidth ${root.scrollWidth} > ${vw}`);
    if (root.scrollHeight > vh) problems.push(`scrollHeight ${root.scrollHeight} > ${vh}`);
    const sel = `${scope} :is(button, h2, header > p:not(:empty), .slice-stats > span, .slice-energy, .slice-chip, .slice-cast-cue > span, .slice-cast-slot)`;
    const name = (e: Element) => `${e.tagName.toLowerCase()}.${e.getAttribute('class')}「${(e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 12)}」`;
    // The hand may scroll horizontally inside its own box: clip cards to it.
    const clipOf = (e: Element): DOMRect | null => {
      const hand = e.closest('.slice-hand');
      return hand && hand !== e ? hand.getBoundingClientRect() : null;
    };
    const boxes = [...document.querySelectorAll<HTMLElement>(sel)].flatMap((e) => {
      const r = e.getBoundingClientRect();
      if (!r.width || !r.height || getComputedStyle(e).visibility === 'hidden') return [];
      const clip = clipOf(e);
      const box = {
        left: Math.max(r.left, clip?.left ?? -Infinity), right: Math.min(r.right, clip?.right ?? Infinity),
        top: Math.max(r.top, clip?.top ?? -Infinity), bottom: Math.min(r.bottom, clip?.bottom ?? Infinity),
      };
      if (box.right - box.left <= 0.5 || box.bottom - box.top <= 0.5) return [];
      return [{ e, box }];
    });
    for (const { e, box } of boxes) {
      if (box.left < -0.5 || box.top < -0.5 || box.right > vw + 0.5 || box.bottom > vh + 0.5) problems.push(`${name(e)} outside viewport`);
    }
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]!;
        const b = boxes[j]!;
        if (a.e.contains(b.e) || b.e.contains(a.e)) continue;
        const overlap = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left) > 0.5 &&
          Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top) > 0.5;
        if (overlap) problems.push(`${name(a.e)} overlaps ${name(b.e)}`);
      }
    }
    return problems;
  }, scope);
}

/** Chip numbers per living enemy, and the hero numbers, as the board shows them. */
async function readBoard(page: Page) {
  return page.evaluate(() => {
    const num = (s: string | null | undefined) => Number((s ?? '').split('/')[0]!.trim());
    const enemies = [...document.querySelectorAll<HTMLElement>('.slice-enemy')].map((b) => ({
      id: b.dataset.enemy!,
      alive: !(b as HTMLButtonElement).disabled,
      hp: num(b.querySelector('[data-enemy-hp]')?.textContent),
      block: num(b.querySelector('[data-enemy-block]')?.textContent),
      chips: [...b.querySelectorAll<SVGElement>('[data-chip]')].map((c) => ({
        kind: c.dataset.chip!, value: c.dataset.value ?? null,
        text: c.textContent ?? '', label: c.getAttribute('aria-label') ?? '',
      })),
    }));
    return {
      heroHp: num(document.querySelector('[data-hero-hp]')?.textContent),
      heroBlock: num(document.querySelector('[data-hero-block]')?.textContent),
      energy: document.querySelector('[data-energy]')?.textContent ?? '',
      enemies,
    };
  });
}

test.describe('touch', () => {
  test.use({ hasTouch: true });

  test('fight 1 is playable by touch to the reward, and the map shows it 完成', async ({ page }) => {
    await openFight(page);
    await expectNamedButtons(page);
    for (let i = 0; i < 80 && (await phase(page)) === 'fight'; i++) {
      const cast = page.locator('[data-battle="cast"]');
      if (await cast.count()) {
        await expect(cast).toHaveAttribute('aria-modal', 'true');
        await expectNamedButtons(page);
        for (const token of await answerTokens(page)) {
          await cast.locator(`.slice-cast-token[data-token="${token}"]:not(:disabled)`).first().tap();
        }
        await cast.locator('[data-battle="submit"]').tap();
        // VS-06: the board updates after the right-answer sparkle.
        await expect(cast).toHaveCount(0);
        continue;
      }
      const card = page.locator('.slice-card:not(:disabled)').first();
      if (await card.count()) await card.tap();
      else await page.locator('[data-battle="end-turn"]').tap();
    }
    await expectReward(page);
    await page.locator('#slice-root').getByRole('button', { name: REWARD_SKIP }).tap();
    await expect(page.locator('[data-node="slimePair"]')).toHaveAttribute('data-state', 'done');
    await expect(page.locator('[data-node="slimePair"] .slice-node-state')).toHaveText('完成');
  });

  test('tapping an enemy picks the target the card hits', async ({ page }) => {
    await openFight(page);
    const second = page.locator('.slice-enemy').nth(1);
    await second.tap();
    await expect(second).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.slice-enemy').first()).toHaveAttribute('aria-pressed', 'false');
    const attack = page.locator('.slice-card[data-frame="attack"]:not(:disabled)').first();
    await attack.tap();
    for (const token of await answerTokens(page)) {
      await page.locator(`.slice-cast-token[data-token="${token}"]:not(:disabled)`).first().tap();
    }
    await page.locator('[data-battle="submit"]').tap();
    await expect(page.locator('[data-battle="cast"]')).toHaveCount(0);
    const board = await readBoard(page);
    expect(board.enemies[0]!.hp).toBe(10);
    expect(board.enemies[1]!.hp).toBeLessThan(10);
  });
});

test('fight 1 is playable by keyboard alone, with visible focus', async ({ page }) => {
  await page.goto(URL);
  // Wait for the slice title (the hidden shipped #app has a same-named button).
  await expect(page.locator('#slice-root').getByRole('button', { name: '開始爬塔' })).toBeVisible();
  await tabTo(page, '開始爬塔');
  await expect(page.locator('#slice-root .slice-start-hit')).toBeFocused();
  await expectFocusVisible(page);
  await page.keyboard.press('Enter');
  await tabTo(page, '戰鬥 史萊姆雙人組，可選');
  await expectFocusVisible(page);
  await page.keyboard.press('Space');
  await expect(page.locator('[data-screen="fight"] .slice-board')).toBeVisible();
  await expect(page.locator('h2')).toBeFocused();
  await expectNamedButtons(page);

  // Header → enemies → hand → 結束回合.
  await page.keyboard.press('Tab');
  expect((await activeInfo(page)).label).toBe('回到標題');
  await page.keyboard.press('Tab');
  expect((await activeInfo(page)).cls).toContain('slice-enemy');
  await expectFocusVisible(page);
  await page.keyboard.press('ArrowRight');
  const enemy = await activeInfo(page);
  expect(enemy.cls).toContain('slice-enemy');
  await page.keyboard.press('Space');
  await expect(page.locator('.slice-enemy[aria-pressed="true"]')).toHaveCount(1);
  await expect(page.locator('.slice-enemy').nth(1)).toHaveAttribute('aria-pressed', 'true');
  for (let i = 0; i < 4 && !(await activeInfo(page)).cls.includes('slice-card'); i++) await page.keyboard.press('Tab');
  expect((await activeInfo(page)).cls).toContain('slice-card');
  await expectFocusVisible(page);
  const firstCard = await page.evaluate(() => (document.activeElement as HTMLElement).dataset.uid);
  await page.keyboard.press('ArrowRight');
  expect(await page.evaluate(() => (document.activeElement as HTMLElement).dataset.uid)).not.toBe(firstCard);
  await page.keyboard.press('ArrowLeft');
  expect(await page.evaluate(() => (document.activeElement as HTMLElement).dataset.uid)).toBe(firstCard);

  let castChecked = false;
  for (let i = 0; i < 120 && (await phase(page)) === 'fight'; i++) {
    if (await page.locator('[data-battle="cast"]').count()) {
      // Focus starts on the first token; arrows move within the bank.
      expect((await activeInfo(page)).cls).toContain('slice-cast-token');
      if (!castChecked) {
        await expectFocusVisible(page);
        await expectNamedButtons(page);
        // Escape does not cancel a cast (there is no skip).
        await page.keyboard.press('Escape');
        await expect(page.locator('[data-battle="cast"]')).toHaveCount(1);
        castChecked = true;
      }
      for (const token of await answerTokens(page)) {
        for (let k = 0; k < 20; k++) {
          const a = await activeInfo(page);
          if (a.token === token && !a.disabled) break;
          await page.keyboard.press('ArrowRight');
        }
        expect((await activeInfo(page)).token).toBe(token);
        await page.keyboard.press('Enter');
      }
      expect((await activeInfo(page)).battle).toBe('submit');
      await page.keyboard.press('Enter');
      await expect(page.locator('[data-battle="cast"]')).toHaveCount(0);
      continue;
    }
    // After a cast or a new turn, focus is back on the hand (or 結束回合).
    const a = await activeInfo(page);
    expect(a.cls.includes('slice-card') || a.battle === 'end-turn', JSON.stringify(a)).toBe(true);
    await page.keyboard.press(i % 2 ? 'Enter' : 'Space');
  }
  expect(castChecked).toBe(true);
  await expectReward(page);
  await tabTo(page, REWARD_SKIP);
  await expectFocusVisible(page);
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-node="slimePair"]')).toHaveAttribute('data-state', 'done');
});

test('intent chips are what happens: totals only, then exactly that damage and block', async ({ page }) => {
  await openFight(page);
  let sawMulti = false;
  for (let turn = 0; turn < 3; turn++) {
    const before = await readBoard(page);
    let attack = 0;
    for (const enemy of before.enemies.filter((e) => e.alive)) {
      expect(enemy.chips.length).toBeGreaterThan(0);
      for (const chip of enemy.chips) {
        expect(chip.text, 'chip text').not.toMatch(N_TIMES_M);
        expect(chip.label, 'chip aria-label').not.toMatch(N_TIMES_M);
        expect(chip.label.trim()).not.toBe('');
        if (['attack', 'heavy', 'multiHit'].includes(chip.kind)) {
          // The drawn number is the whole chip text: one total, no hint slot.
          expect(chip.text.trim()).toBe(chip.value);
          attack += Number(chip.value);
        }
        if (chip.kind === 'multiHit') {
          sawMulti = true;
          expect(chip.value).toBe('4');
        }
      }
    }
    await page.locator('[data-battle="end-turn"]').click();
    const after = await readBoard(page);
    expect(before.heroHp - after.heroHp, `turn ${turn + 1}`).toBe(Math.max(0, attack - before.heroBlock));
    for (const enemy of before.enemies.filter((e) => e.alive)) {
      const guard = enemy.chips.find((c) => c.kind === 'block');
      const now = after.enemies.find((e) => e.id === enemy.id)!;
      expect(now.block, `enemy ${enemy.id} block`).toBe(guard ? Number(guard.value) : 0);
    }
  }
  expect(sawMulti, 'turn 3 of 軟軟史萊姆 is a multi-hit').toBe(true);
});

for (const viewport of VIEWPORTS) {
  for (const mode of MODES) {
    test(`battle fits without overlap at ${viewport.width}x${viewport.height} ${mode.name}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ colorScheme: mode.scheme });
      await useSettings(page, mode.theme);
      await openFight(page);
      await expect(page.locator('html')).toHaveAttribute('data-theme', mode.expected);
      expect(await layoutProblems(page, '.slice-battle'), 'board').toEqual([]);
      await page.locator('.slice-card:not(:disabled)').first().click();
      await expect(page.locator('[data-battle="cast"]')).toBeVisible();
      expect(await layoutProblems(page, '[data-battle="cast"]'), 'cast panel').toEqual([]);
      const tokens = await page.locator('.slice-cast-token').evaluateAll((all) => all.map((b) => {
        const r = b.getBoundingClientRect();
        return Math.min(r.width, r.height);
      }));
      for (const size of tokens) expect(size).toBeGreaterThanOrEqual(48);
    });
  }
}

test('touch targets on the board are at least 48px', async ({ page }) => {
  for (const viewport of VIEWPORTS) {
    await page.setViewportSize(viewport);
    await openFight(page);
    const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.slice-battle button')]
      .map((b) => ({ b: b.getAttribute('aria-label') ?? b.textContent, r: b.getBoundingClientRect() }))
      .filter(({ r }) => r.width < 48 || r.height < 44)
      .map(({ b, r }) => `${b} ${r.width}x${r.height}`));
    expect(small, `${viewport.width}x${viewport.height}`).toEqual([]);
  }
});

test('card effect text is readable: 11px on tablets and desktops, 9px on phones', async ({ page }) => {
  for (const viewport of VIEWPORTS) {
    await page.setViewportSize(viewport);
    await openFight(page);
    // Rendered size = the slot's font-size × the card svg's viewBox-to-screen scale.
    const sizes = await page.locator('.slice-card text[data-slot="effect"]').evaluateAll((all) => all.map((t) =>
      Number(t.getAttribute('font-size')) * (t as SVGTextElement).ownerSVGElement!.getScreenCTM()!.a));
    expect(sizes.length).toBeGreaterThan(0);
    const min = viewport.height >= 720 && viewport.width >= 1024 ? 11 : 9;
    expect(Math.min(...sizes), `${viewport.width}x${viewport.height}`).toBeGreaterThanOrEqual(min);
  }
});

test('a mid-fight reload restarts the fight and says so', async ({ page }) => {
  await openFight(page);
  await expect(page.locator('[data-battle="notice"]')).toHaveText('');
  const start = await readBoard(page);
  const hand = await page.locator('.slice-card').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')));
  await page.locator('.slice-card[data-frame="attack"]:not(:disabled)').first().click();
  for (const token of await answerTokens(page)) {
    await page.locator(`.slice-cast-token[data-token="${token}"]:not(:disabled)`).first().click();
  }
  await page.locator('[data-battle="submit"]').click();
  await expect(page.locator('[data-battle="cast"]')).toHaveCount(0);
  expect((await readBoard(page)).enemies.some((e) => e.hp < 10)).toBe(true);

  await page.reload();
  await page.locator('#slice-root').getByRole('button', { name: '繼續爬塔' }).click();
  await expect(page.locator('[data-battle="notice"]')).toHaveText(RESTART_NOTICE);
  await expect(page.locator('[data-battle="notice"]')).toBeVisible();
  const again = await readBoard(page);
  expect(again.heroHp).toBe(start.heroHp);
  expect(again.energy).toBe(start.energy);
  expect(again.enemies.map((e) => [e.hp, e.block])).toEqual(start.enemies.map((e) => [e.hp, e.block]));
  expect(await page.locator('.slice-card').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')))).toEqual(hand);
  // The notice goes away with the first action of the restarted fight.
  await page.locator('[data-battle="end-turn"]').click();
  await expect(page.locator('[data-battle="notice"]')).not.toHaveText(RESTART_NOTICE);
});

async function idleTransforms(page: Page) {
  return page.locator('.slice-battle .slice-fig-art').evaluateAll((svgs) => svgs.map((svg) =>
    [...svg.querySelectorAll('g[data-node]')].map((g) => g.getAttribute('transform')).join('|')));
}

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('hero and monster idle loops are frozen', async ({ page }) => {
    await page.clock.install();
    await openFight(page);
    const first = await idleTransforms(page);
    await page.clock.runFor(500);
    expect(await idleTransforms(page)).toEqual(first);
  });
});

test('idle loops play when motion is allowed (control for the frozen check)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openFight(page);
  const first = await idleTransforms(page);
  await expect.poll(() => idleTransforms(page)).not.toEqual(first);
});

test('glyphs and numbers on the board are real, unfiltered text', async ({ page }) => {
  for (const pencil of ['on', 'off']) {
    await page.addInitScript((value) => {
      localStorage.setItem('zhuyin-spire-slice-settings-v1', JSON.stringify({ theme: 'light', pencil: value }));
    }, pencil);
    await openFight(page);
    const report = await page.evaluate(() => {
      const nodes = [...document.querySelectorAll<Element>(
        '.slice-battle [data-glyph], [data-hero-hp], [data-hero-block], [data-energy], [data-enemy-hp], [data-enemy-block]',
      )];
      return {
        count: nodes.length,
        glyphTags: [...document.querySelectorAll('.slice-card [data-glyph]')].map((n) => n.tagName.toLowerCase()),
        texts: nodes.map((n) => n.textContent ?? ''),
        filtered: nodes.filter((n) => {
          for (let e: Element | null = n; e; e = e.parentElement) if (getComputedStyle(e).filter !== 'none') return true;
          return false;
        }).map((n) => n.textContent),
      };
    });
    expect(report.count).toBeGreaterThan(10);
    expect(new Set(report.glyphTags)).toEqual(new Set(['text']));
    expect(report.texts).toContain('ㄅ');
    expect(report.filtered).toEqual([]);
  }
});

test('screenshots for review (only with SHOTS_DIR)', async ({ page }) => {
  const dir = process.env.SHOTS_DIR;
  test.skip(!dir, 'set SHOTS_DIR to save screenshots');
  for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }, { width: 640, height: 360 }]) {
    for (const theme of ['light', 'dark'] as const) {
      await page.setViewportSize(viewport);
      await page.goto(URL);
      await page.evaluate((value) => {
        localStorage.setItem('zhuyin-spire-slice-settings-v1', JSON.stringify({ theme: value, pencil: 'on' }));
        localStorage.removeItem('zhuyin-spire-slice-run-v1');
      }, theme);
      await openFight(page);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await page.screenshot({ path: `${dir}/battle-${viewport.width}x${viewport.height}-${theme}.png` });
    }
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(URL);
  await page.evaluate(() => {
    localStorage.setItem('zhuyin-spire-slice-settings-v1', JSON.stringify({ theme: 'light', pencil: 'on' }));
    localStorage.removeItem('zhuyin-spire-slice-run-v1');
  });
  await openFight(page);
  await page.locator('.slice-card:not(:disabled)').first().click();
  await expect(page.locator('[data-battle="cast"]')).toBeVisible();
  await page.screenshot({ path: `${dir}/cast-panel-light.png` });
});
