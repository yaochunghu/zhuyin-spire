import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { waitForFiniteAnimations } from './waitForFiniteAnimations';

const KEY = 'zhuyin-spire-slice-run-v1';
const ORDER = ['ㄅ', 'ㄆ', 'ㄇ', 'ㄊ', 'ㄌ', 'ㄍ', 'ㄎ', 'ㄏ'];
const saved = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), KEY);

async function shot(page: Page, info: TestInfo, name: string) {
  await waitForFiniteAnimations(page);
  const path = info.outputPath(`${name}.png`);
  await page.screenshot({ path });
  await info.attach(name, { path, contentType: 'image/png' });
}

async function fight(page: Page) {
  for (let i = 0; i < 200; i++) {
    if (await page.locator('[data-battle="continue"]').count() || !(await page.locator('main[data-screen="fight"]').count())) return;
    const cast = page.locator('[data-battle="cast"]');
    if (await cast.count()) {
      const tokens = (await saved(page)).prompt.answerTokens as string[];
      for (const token of tokens) await cast.locator(`.slice-cast-token[data-token="${token}"]:not(:disabled)`).first().click();
      await cast.locator('[data-battle="submit"]').click();
      await expect(cast).toHaveCount(0);
    } else {
      const attack = page.locator('.slice-card[data-frame="attack"]:not(:disabled)').first();
      const any = page.locator('.slice-card:not(:disabled)').first();
      if (await attack.count()) await attack.click();
      else if (await any.count()) await any.click();
      else await page.locator('[data-battle="end-turn"]').click();
    }
  }
  throw new Error('fight did not end');
}

for (const theme of ['light', 'dark'] as const) {
  test(`fresh slice run (${theme})`, async ({ page }, info) => {
    // The slowest local full run took about 52s under parallel load; allow CI headroom.
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await page.addInitScript(() => localStorage.setItem('zhuyin-spire-slice-settings-v1', JSON.stringify({ theme: 'follow', pencil: 'on' })));
    await page.goto('/?slice=1&seed=7');
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await shot(page, info, 'title');
    await page.getByRole('button', { name: '開始爬塔' }).click();
    await expect(page.locator('main')).toHaveAttribute('data-screen', 'map');
    await shot(page, info, 'map');
    for (const node of ['slimePair', 'swarmFodder', 'slimeTriple', 'boss']) {
      if (node === 'boss') {
        await page.locator('[data-node="rest"]').click();
        await expect(page.locator('main')).toHaveAttribute('data-screen', 'rest');
        await shot(page, info, 'rest');
        await page.getByRole('button', { name: '休息一下，把心補回來' }).click();
        await expect(page.locator('main')).toHaveAttribute('data-screen', 'map');
        await shot(page, info, 'map-after-rest');
      }
      await page.locator(`[data-node="${node}"]`).click();
      await expect(page.locator('main')).toHaveAttribute('data-screen', 'fight');
      await shot(page, info, `${node}-start`);
      await fight(page);
      await shot(page, info, `${node}-after`);
      // A won fight goes straight to the reward screen; the won boss holds its defeated
      // board until 繼續 ▶ first. Skipping the boss reward leads to the end screen.
      if (node === 'boss') await page.locator('[data-battle="continue"]').click();
      await expect(page.locator('main')).toHaveAttribute('data-screen', 'reward');
      await shot(page, info, `${node}-reward`);
      await page.locator('[data-reward="skip"]').click();
      if (node === 'boss') break;
      await expect(page.locator('main')).toHaveAttribute('data-screen', 'map');
      await shot(page, info, `${node}-map`);
    }
    await expect(page.locator('main')).toHaveAttribute('data-screen', 'end');
    await expect(page.locator('main')).toHaveAttribute('data-ending', 'win');
    const answered = (await saved(page)).answeredSymbols as string[];
    const symbols = ORDER.filter((symbol) => answered.includes(symbol));
    expect(new Set(answered)).toEqual(new Set(symbols));
    const stickers = page.locator('[role="list"] [role="listitem"].slice-sticker');
    const labels = await stickers.evaluateAll((all) => all.map((el) => el.getAttribute('aria-label')));
    expect(labels).toEqual(symbols);
    expect(new Set(labels).size).toBe(labels.length);
    await expect(page.locator('[data-end="praise"]')).toHaveText(symbols.length ? `你認得了 ${symbols.join(' ')}` : '下次再一起認注音');
    await shot(page, info, 'end');
    expect(errors).toEqual([]);
  });
}
