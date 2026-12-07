import { test, expect, type Page } from '@playwright/test';
import { waitForFiniteAnimations } from './waitForFiniteAnimations';

/* VS-09 reward, rest and both endings (win, faint) with 今天的音 and 再玩一次. Flag on (?slice=1). */

const KEY = 'zhuyin-spire-slice-run-v1';
const SETTINGS = 'zhuyin-spire-slice-settings-v1';
const SEED = 7;
const VIEWPORTS = [{ width: 640, height: 360 }, { width: 844, height: 390 }, { width: 390, height: 844 }, { width: 1280, height: 720 }, { width: 1024, height: 768 }];
const SHOT_SIZES = [{ width: 640, height: 360 }, { width: 390, height: 844 }];
const PLAY = { width: 1280, height: 720 };
const PICK = '🎉 選一張';
const SKIP = '先不要';
const REST_HEAL = '休息一下，把心補回來';
const PLAY_AGAIN = '再玩一次';
const STICKER_LABEL = '今天的音';
const ADULT_LABEL = '給大人看';
const PRAISE_NONE = '下次再一起認注音';
/** The slice pool's symbols in 注音 order; stickers and praise follow it. */
const ZHUYIN_ORDER = ['ㄅ', 'ㄆ', 'ㄇ', 'ㄊ', 'ㄌ', 'ㄍ', 'ㄎ', 'ㄏ'];
/** AC6: no percent, "Run over", 死, 失敗, stub text or Latin-letter pinyin on a child screen. */
const AC6 = /[%％]|run over|死|失敗|\u9084\u6c92\u505a\u597d|[A-Za-zÀ-ɏ]/i;

type Seeded = 'reward' | 'rest' | 'keepsake' | 'fight1' | 'fight2';

async function useTheme(page: Page, theme: string) {
  await page.addInitScript(([key, value]) => localStorage.setItem(key!, JSON.stringify({ theme: value, pencil: 'on' })), [SETTINGS, theme]);
}

const saved = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), KEY);

/**
 * Real run modules only (run.ts, save.ts): play to a checkpoint and save it, then
 * resume through 繼續爬塔. `keepsake` is the boss reward with every pool symbol
 * answered (8 stickers). `fight1` is fight 1 with 1 生命 in fightStart, so the
 * reload restarts it there and the next end turn faints with nothing answered;
 * `fight2` is the same in the fork fight, after fight 1 was won (stickers).
 * `restHp` is the 生命 the rest screen opens with (of 40).
 */
async function seed(page: Page, at: Seeded, restHp = 10) {
  await page.goto(`/?slice=1&seed=${SEED}`);
  await page.evaluate(async ([at, seed, restHp]) => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const r = await load('/src/slice/run/run.ts'); const save = await load('/src/slice/run/save.ts');
    const cards = await load('/src/data/cards.ts'); const rewards = await load('/src/slice/run/rewards.ts');
    const s = r.createSliceRun(seed); r.startRun(s);
    if (at === 'keepsake') s.hp = s.maxHp = 1000;
    const win = () => { for (let i = 0; s.phase === 'fight' && i < 300; i++) {
      const c = s.combat; const card = c.hand.find((x: { defId: string }) => x.defId === 'bo' && c.energy >= 1);
      if (card) { const p = r.playCard(s, card.uid); r.answerCast(s, p.answerTokens); } else r.endTurn(s);
    } if (s.phase !== 'reward') throw Error('fight not won'); };
    if (at === 'fight1') {
      r.chooseNode(s, 'slimePair');
      s.fightStart.hp = 1;
    } else {
      r.chooseNode(s, 'slimePair'); win();
      if (at === 'fight2') {
        r.pickReward(s, 'skip'); r.chooseNode(s, 'swarmFodder');
        s.fightStart.hp = 1;
      } else if (at !== 'reward') {
        r.pickReward(s, 'skip'); r.chooseNode(s, 'swarmFodder'); win(); r.pickReward(s, 'skip');
        r.chooseNode(s, 'slimeTriple'); win(); r.pickReward(s, 'skip');
        r.chooseNode(s, 'rest');
        if (at === 'rest') s.hp = restHp;
      }
      if (at === 'keepsake') {
        r.rest(s); r.chooseNode(s, 'boss'); win();
        s.answeredSymbols = rewards.SLICE_CARD_POOL.map((id: string) => cards.getCard(id).zhuyin);
      }
    }
    if (!save.saveSliceRun(s)) throw Error('save failed');
  }, [at, SEED, restHp] as const);
  await page.reload();
  await page.locator('#slice-root').getByRole('button', { name: '繼續爬塔' }).click();
}

async function layoutProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const problems: string[] = [];
    const root = document.documentElement;
    const vw = root.clientWidth;
    const vh = root.clientHeight;
    if (root.scrollWidth > vw) problems.push(`scrollWidth ${root.scrollWidth} > ${vw}`);
    if (root.scrollHeight > vh) problems.push(`scrollHeight ${root.scrollHeight} > ${vh}`);
    const sel = '.slice-v9 :is(button, summary, h2, header > p:not(:empty), .slice-end-heading, .slice-end-praise, .slice-end-adult[open] > p, .slice-sticker, .slice-keepsake, .slice-end-art, .slice-v9-stage)';
    const name = (e: Element) => `${e.tagName.toLowerCase()}.${e.getAttribute('class')}「${(e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 12)}」`;
    const boxes = [...document.querySelectorAll<HTMLElement>(sel)].flatMap((e) => {
      const r = e.getBoundingClientRect();
      return r.width && r.height ? [{ e, r }] : [];
    });
    for (const { e, r } of boxes) {
      if (r.left < -0.5 || r.top < -0.5 || r.right > vw + 0.5 || r.bottom > vh + 0.5) problems.push(`${name(e)} outside viewport`);
    }
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]!;
        const b = boxes[j]!;
        if (a.e.contains(b.e) || b.e.contains(a.e)) continue;
        const overlap = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 0.5 &&
          Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 0.5;
        if (overlap) problems.push(`${name(a.e)} overlaps ${name(b.e)}`);
      }
    }
    // Live text must sit inside its own box (the message in its slot, no clipping).
    for (const t of document.querySelectorAll<HTMLElement>('.slice-v9 :is(h2, .slice-btn, summary, .slice-end-heading, .slice-end-praise, .slice-end-adult[open] > p)')) {
      if (t.scrollWidth > t.clientWidth + 1) problems.push(`${name(t)} text wider than its box`);
    }
    // Heading, praise and the opened adult line stay one readable line (≥ 16 px praise).
    for (const t of document.querySelectorAll<HTMLElement>('.slice-end-heading, .slice-end-praise, .slice-end-adult[open] > p')) {
      const lh = parseFloat(getComputedStyle(t).lineHeight);
      if (t.getBoundingClientRect().height > lh * 1.5) problems.push(`${name(t)} wraps`);
    }
    const praise = document.querySelector<HTMLElement>('.slice-end-praise');
    if (praise && parseFloat(getComputedStyle(praise).fontSize) < 16) problems.push(`praise ${getComputedStyle(praise).fontSize}`);
    // 今天的音 heading: a fixed 14 px CSS line, not scaled with the art or the stickers.
    const heading = document.querySelector<HTMLElement>('.slice-end-heading');
    if (heading && getComputedStyle(heading).fontSize !== '14px') problems.push(`heading ${getComputedStyle(heading).fontSize}`);
    // One tight stack: heading, praise, gifts; no empty band between them.
    if (heading && praise) {
      const hb = heading.getBoundingClientRect();
      const pb = praise.getBoundingClientRect();
      if (pb.top < hb.bottom - 0.5 || pb.top - hb.bottom > 16) problems.push(`heading to praise gap ${pb.top - hb.bottom}`);
      const gifts = [...document.querySelectorAll<HTMLElement>('.slice-end-gifts > *')].map((e) => e.getBoundingClientRect().top);
      if (gifts.length && (Math.min(...gifts) < pb.bottom - 0.5 || Math.min(...gifts) - pb.bottom > 16)) {
        problems.push(`praise to gifts gap ${Math.min(...gifts) - pb.bottom}`);
      }
    }
    return problems;
  });
}

async function smallButtons(page: Page): Promise<string[]> {
  // Same rule as VS-05 to VS-08: every button (and the 給大人看 summary) ≥48px wide, ≥44px tall.
  return page.locator('.slice-v9 :is(button, summary)').evaluateAll((all) => all.map((e) => {
    const r = e.getBoundingClientRect();
    return { b: e.getAttribute('aria-label') ?? e.textContent, w: r.width, h: r.height };
  }).filter((x) => x.w < 48 || x.h < 44).map((x) => `${x.b} ${x.w}x${x.h}`));
}

async function childCopy(page: Page) {
  const text = await page.evaluate(() => document.body.innerText);
  expect(text).not.toMatch(AC6);
}

/**
 * End screen, both endings: praise names the stickers (注音 order) or invites
 * back; the 給大人看 details is closed, and its line (the screen's only numbers)
 * matches the saved run. Leaves the details open.
 */
async function expectEndCounts(page: Page) {
  const s = await saved(page);
  const history = Object.values(s.history) as { attempts: number; correct: number }[];
  const right = history.reduce((n, p) => n + p.correct, 0);
  const wrong = history.reduce((n, p) => n + p.attempts - p.correct, 0);
  const stickers = page.locator('[role="list"] [role="listitem"].slice-sticker');
  const symbols = await stickers.evaluateAll((all) => all.map((e) => e.getAttribute('aria-label')!));
  expect(ZHUYIN_ORDER.filter((x) => symbols.includes(x)), 'stickers in 注音 order').toEqual(symbols);
  expect(new Set(symbols).size).toBe(symbols.length);
  for (const x of symbols) expect(s.answeredSymbols).toContain(x);
  const praise = page.locator('[data-end="praise"]');
  await expect(praise).toHaveText(symbols.length ? `你認得了 ${symbols.join(' ')}` : PRAISE_NONE);
  expect(await praise.evaluate((e) => [e.tagName, e.closest('svg'), getComputedStyle(e).filter, parseFloat(getComputedStyle(e).fontSize) >= 16]))
    .toEqual(['P', null, 'none', true]);
  await expect(page.locator('[data-screen-heading]')).not.toHaveText(await praise.textContent() ?? '');
  // 今天的音 once when there are stickers, as a live 14 px gifts heading (a p, not
  // an h2, not in an svg) directly before the praise. With no stickers, omit it.
  const heading = page.locator('[data-end="heading"]');
  await expect(praise).toBeVisible();
  expect(await page.locator('h2').count()).toBe(1);
  if (symbols.length) {
    await expect(heading).toHaveCount(1);
    await expect(heading).toHaveText(STICKER_LABEL);
    await expect(heading).toBeVisible();
    expect(await heading.evaluate((e) => [e.tagName, e.closest('svg'), getComputedStyle(e).fontSize, getComputedStyle(e).fontWeight]))
      .toEqual(['P', null, '14px', '700']);
    await expect(heading.locator('xpath=following-sibling::*[1]')).toHaveAttribute('data-end', 'praise');
  } else {
    await expect(heading).toHaveCount(0);
    await expect(page.locator('.slice-end-heading')).toHaveCount(0);
  }
  // No sticker carries 今天的音 or a label slot.
  await expect(page.locator('.slice-sticker text[data-slot="label"]')).toHaveCount(0);
  expect(await page.locator('.slice-sticker svg').evaluateAll((all) => all.some((e) => e.textContent!.includes('今天的音')))).toBe(false);
  if (symbols.length) {
    // The praise comes directly before the gifts: the stickers follow it.
    expect(await praise.evaluate((e) => !!(e.compareDocumentPosition(document.querySelector('.slice-stickers')!) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
    await expect(praise.locator('xpath=following-sibling::*[1]')).toHaveClass('slice-end-gifts');
  } else {
    await expect(page.locator('.slice-stickers')).toHaveCount(0);
  }
  const adult = page.locator('details[data-end="adult"]');
  await expect(adult).not.toHaveAttribute('open');
  await expect(adult.locator('summary')).toHaveText(ADULT_LABEL);
  // Every rendered text outside the details. The keepsake's card face keeps its
  // printed cost (as in the hand and the reward pick): a card number, not a score.
  const digits = () => page.evaluate(() => {
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const found: string[] = [];
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.parentElement!;
      if (el.closest('[data-end="adult"], .slice-keepsake, script, style') || !el.checkVisibility()) continue;
      found.push(...(n.textContent!.match(/[0-9]/g) ?? []));
    }
    return found.length ? found : null;
  });
  expect(await digits(), 'no numbers outside 給大人看').toBeNull();
  // Closed, the details shows only its label: no number anywhere in the page text.
  expect(await page.evaluate(() => {
    const keep = document.querySelector<HTMLElement>('.slice-keepsake');
    return keep ? document.body.innerText.replace(keep.innerText, '') : document.body.innerText;
  })).not.toMatch(/[0-9]/);
  await adult.locator('summary').click();
  await expect(adult).toHaveAttribute('open', '');
  await expect(adult.locator('p')).toHaveText(`答對 ${right} 題，答錯 ${wrong} 題，認得 ${symbols.length} 個音`);
  await expect(adult.locator('p')).toBeVisible();
  expect(await digits(), 'no numbers outside 給大人看').toBeNull();
  return { right, wrong, known: symbols.length };
}

/** One fight through the real UI: tap the saved answer tokens; attack first. */
async function playFight(page: Page) {
  for (let i = 0; i < 200; i++) {
    if (await page.locator('[data-battle="continue"]').count()) return;
    if ((await saved(page)).phase !== 'fight') return;
    const cast = page.locator('[data-battle="cast"]');
    if (await cast.count()) {
      const tokens = (await saved(page)).prompt.answerTokens as string[];
      for (const token of tokens) await cast.locator(`.slice-cast-token[data-token="${token}"]:not(:disabled)`).first().click();
      await cast.locator('[data-battle="submit"]').click();
      await expect(cast).toHaveCount(0);
      continue;
    }
    const attack = page.locator('.slice-card[data-frame="attack"]:not(:disabled)').first();
    const any = page.locator('.slice-card:not(:disabled)').first();
    if (await attack.count()) await attack.click();
    else if (await any.count()) await any.click();
    else await page.locator('[data-battle="end-turn"]').click();
  }
  throw Error('fight did not end');
}

async function expectReward(page: Page) {
  await expect(page.locator('main')).toHaveAttribute('data-screen', 'reward');
  await expect(page.locator('h2')).toHaveText(PICK);
  await expect(page.locator('h2')).toBeFocused();
  const cards = page.locator('.slice-reward-card[data-reward]');
  await expect(cards).toHaveCount(3);
  const s = await saved(page);
  expect(await cards.evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.reward))).toEqual(s.rewards);
  for (let i = 0; i < 3; i++) {
    // The hand's gate-aware label (注音 ㄅ，name，能量 n) and the live glyph in the VS-A02 frame.
    await expect(cards.nth(i)).toHaveAttribute('aria-label', /^注音 \S+，.+，能量 \d+$/);
    await expect(cards.nth(i).locator('svg text[data-slot="glyph"]')).toHaveCount(1);
  }
  await expect(page.locator('[data-reward="skip"]')).toHaveText(SKIP);
  await expect(page.locator('.slice-hp-value')).toHaveText(`${s.hp} / ${s.maxHp}`);
  await expect(page.locator('.slice-links, .slice-map')).toHaveCount(0);
  await childCopy(page);
}

test('full loop to the win ending through the UI, then 再玩一次', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize(PLAY);
  await useTheme(page, 'light');
  await page.goto(`/?slice=1&seed=${SEED}`);
  await page.evaluate((key) => localStorage.removeItem(key), KEY);
  await page.reload();
  await page.locator('#slice-root').getByRole('button', { name: '開始爬塔' }).click();

  // Fight 1 → reward: pick a card (Tab order: cards, then skip).
  await page.locator('[data-node="slimePair"]').click();
  await playFight(page);
  await expectReward(page);
  await page.keyboard.press('Tab');
  const first = page.locator('.slice-reward-card').first();
  await expect(first).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-reward="skip"]')).toBeFocused();
  const picked = await first.getAttribute('data-reward');
  const deck = (await saved(page)).deck.length;
  await first.click();
  await expect(page.locator('main')).toHaveAttribute('data-screen', 'map');
  expect((await saved(page)).deck).toHaveLength(deck + 1);
  expect((await saved(page)).deck.at(-1)).toBe(picked);

  // Fork → reward: skip.
  await page.locator('[data-node="swarmFodder"]').click();
  await playFight(page);
  await expectReward(page);
  await page.locator('[data-reward="skip"]').click();
  await expect(page.locator('main')).toHaveAttribute('data-screen', 'map');
  expect((await saved(page)).deck).toHaveLength(deck + 1);

  // Fight 3 → reward: pick by keyboard.
  await page.locator('[data-node="slimeTriple"]').click();
  await playFight(page);
  await expectReward(page);
  await page.locator('.slice-reward-card').nth(1).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('main')).toHaveAttribute('data-screen', 'map');

  // Rest: the campfire shows the heal it will really give (capped at the missing 生命).
  await page.locator('[data-node="rest"]').click();
  await expect(page.locator('main')).toHaveAttribute('data-screen', 'rest');
  await expect(page.locator('h2')).toHaveText('休息');
  const before = await saved(page);
  const amount = Math.min(Math.max(1, Math.floor(before.maxHp * 0.4)), before.maxHp - before.hp);
  const heal = page.locator('svg.slice-campfire text[data-slot="heal"]');
  await expect(heal).toHaveText(`+${amount}`);
  await expect(heal).toHaveAttribute('data-glyph', '');
  expect(await heal.evaluate((e) => getComputedStyle(e).filter)).toBe('none');
  await childCopy(page);
  await page.getByRole('button', { name: REST_HEAL }).click();
  await expect(page.locator('main')).toHaveAttribute('data-screen', 'map');
  const healed = before.hp + amount;
  expect((await saved(page)).hp).toBe(healed);
  await expect(page.locator('.slice-hp-value')).toHaveText(`${healed} / ${before.maxHp}`);

  // Boss. Setup only: enough 生命 in fightStart to see the boss out (as in
  // slice-vs08); the reload restarts the fight from it. The fight is played in the UI.
  await page.locator('[data-node="boss"]').click();
  await page.evaluate(async (key) => {
    const save = await import(/* @vite-ignore */ '/src/slice/run/save.ts');
    const s = save.loadSliceRun()!;
    s.fightStart!.hp = s.fightStart!.maxHp = 99;
    if (!save.saveSliceRun(s)) throw Error(key);
  }, KEY);
  await page.reload();
  await page.locator('#slice-root').getByRole('button', { name: '繼續爬塔' }).click();
  await playFight(page);
  const cont = page.locator('[data-battle="continue"]');
  await expect(cont).toBeVisible();
  await cont.click();

  // Keepsake pick → win ending.
  await expectReward(page);
  const keepsake = await page.locator('.slice-reward-card').first().getAttribute('data-reward');
  const label = await page.locator('.slice-reward-card').first().getAttribute('aria-label');
  await page.locator('.slice-reward-card').first().click();
  const main = page.locator('main');
  await expect(main).toHaveAttribute('data-screen', 'end');
  await expect(main).toHaveAttribute('data-ending', 'win');
  await expect(page.locator('h2')).toHaveText('好棒！');
  await expect(page.locator('h2')).toBeFocused();
  await expect(page.locator('svg.slice-end-screen')).toHaveAttribute('data-pose', 'cheer');
  await expect(page.locator('svg.slice-end-hero')).toHaveAttribute('data-pose', 'idle');
  const card = page.locator('.slice-keepsake');
  await expect(card).toHaveAttribute('data-keepsake', keepsake!);
  await expect(card).toHaveAttribute('aria-label', label!);
  await expect(card.locator('button')).toHaveCount(0);
  const stickers = page.locator('[role="list"] [role="listitem"].slice-sticker');
  expect(await stickers.count()).toBeGreaterThanOrEqual(1);
  const counts = await expectEndCounts(page);
  expect(counts.right).toBeGreaterThanOrEqual(counts.known);
  // Keyboard: the summary toggles natively.
  await page.locator('[data-end="adult"] summary').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-end="adult"]')).not.toHaveAttribute('open');
  await page.keyboard.press('Space');
  await expect(page.locator('[data-end="adult"]')).toHaveAttribute('open', '');
  const answered = (await saved(page)).answeredSymbols as string[];
  for (let i = 0; i < await stickers.count(); i++) {
    const symbol = await stickers.nth(i).getAttribute('aria-label');
    expect(answered).toContain(symbol);
    await expect(stickers.nth(i).locator('text[data-slot="glyph"]')).toHaveText(symbol!);
    await expect(stickers.nth(i).locator('text[data-slot="label"]')).toHaveCount(0);
    expect(await stickers.nth(i).locator('svg').textContent()).not.toContain(STICKER_LABEL);
  }
  await expect(page.locator('.slice-hp')).toHaveCount(0);
  await childCopy(page);

  // 再玩一次: a fresh run on the map (step 0, full 生命), not the title.
  await page.getByRole('button', { name: PLAY_AGAIN }).click();
  await expect(main).toHaveAttribute('data-screen', 'map');
  await expect(page.locator('#slice-root [data-screen="title"]')).toHaveCount(0);
  const fresh = await saved(page);
  expect(fresh).toMatchObject({ phase: 'map', step: 0, hp: 40, maxHp: 40, keepsake: null, ending: null, answeredSymbols: [] });
  await expect(page.locator('.slice-hp-value')).toHaveText('40 / 40');
  await expect(page.locator('[data-node="slimePair"]')).toHaveAttribute('data-state', 'next');
});

test('faint ending with zero correct: 下次再一起認注音, no stickers, 0 counts, then 再玩一次', async ({ page }) => {
  await page.setViewportSize(PLAY);
  await useTheme(page, 'dark');
  await seed(page, 'fight1');
  for (let i = 0; i < 20 && (await page.locator('[data-battle="end-turn"]').count()); i++) {
    await page.locator('[data-battle="end-turn"]').click();
  }
  const main = page.locator('main');
  await expect(main).toHaveAttribute('data-screen', 'end');
  await expect(main).toHaveAttribute('data-ending', 'faint');
  await expect(page.locator('h2')).toHaveText('休息一下');
  await expect(page.locator('h2')).toBeFocused();
  await expect(page.locator('svg.slice-end-screen')).toHaveAttribute('data-pose', 'faint');
  await expect(page.locator('svg.slice-end-hero')).toHaveAttribute('data-pose', 'faint');
  expect(await page.evaluate(() => document.body.innerText)).not.toContain('好棒');
  await expect(page.locator('.slice-keepsake')).toHaveCount(0);
  // No right answer yet: no sticker row, no 今天的音 heading, the invite, and zero counts.
  await expect(page.locator('.slice-stickers')).toHaveCount(0);
  await expect(page.locator('[data-end="heading"], .slice-end-heading')).toHaveCount(0);
  await expect(page.locator('[data-end="praise"]')).toHaveText(PRAISE_NONE);
  expect(await expectEndCounts(page)).toEqual({ right: 0, wrong: 0, known: 0 });
  await expect(page.locator('[data-end="adult"] p')).toHaveText('答對 0 題，答錯 0 題，認得 0 個音');
  await childCopy(page);
  await page.getByRole('button', { name: PLAY_AGAIN }).click();
  await expect(main).toHaveAttribute('data-screen', 'map');
  expect(await saved(page)).toMatchObject({ phase: 'map', step: 0, hp: 40, ending: null });
});

test('full loop to the faint ending through the UI: fight 1 won, faint in the fork, praise and counts', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize(PLAY);
  await useTheme(page, 'dark');
  await page.goto(`/?slice=1&seed=${SEED}`);
  await page.evaluate((key) => localStorage.removeItem(key), KEY);
  await page.reload();
  await page.locator('#slice-root').getByRole('button', { name: '開始爬塔' }).click();
  await page.locator('[data-node="slimePair"]').click();
  await playFight(page);
  await expectReward(page);
  await page.locator('[data-reward="skip"]').click();
  // Setup only: 1 生命 in fightStart; the reload restarts the fork fight from it.
  await page.locator('[data-node="swarmFodder"]').click();
  await page.evaluate(async (key) => {
    const save = await import(/* @vite-ignore */ '/src/slice/run/save.ts');
    const s = save.loadSliceRun()!;
    s.fightStart!.hp = 1;
    if (!save.saveSliceRun(s)) throw Error(key);
  }, KEY);
  await page.reload();
  await page.locator('#slice-root').getByRole('button', { name: '繼續爬塔' }).click();
  for (let i = 0; i < 20 && (await page.locator('[data-battle="end-turn"]').count()); i++) {
    await page.locator('[data-battle="end-turn"]').click();
  }
  const main = page.locator('main');
  await expect(main).toHaveAttribute('data-ending', 'faint');
  await expect(page.locator('h2')).toHaveText('休息一下');
  await expect(page.locator('.slice-keepsake')).toHaveCount(0);
  const counts = await expectEndCounts(page);
  expect(counts.known).toBeGreaterThanOrEqual(1);
  expect(counts.right).toBeGreaterThanOrEqual(counts.known);
  await childCopy(page);
  await page.getByRole('button', { name: PLAY_AGAIN }).click();
  await expect(main).toHaveAttribute('data-screen', 'map');
});

test('rest shows the capped heal and heals by exactly that (full, near max, low)', async ({ page }) => {
  await page.setViewportSize(PLAY);
  await useTheme(page, 'light');
  for (const [hp, shown] of [[40, 0], [35, 5], [10, 16]] as const) {
    await seed(page, 'rest', hp);
    await expect(page.locator('main')).toHaveAttribute('data-screen', 'rest');
    await expect(page.locator('.slice-hp-value')).toHaveText(`${hp} / 40`);
    await expect(page.locator('text[data-slot="heal"]')).toHaveText(`+${shown}`);
    await page.getByRole('button', { name: REST_HEAL }).click();
    await expect(page.locator('main')).toHaveAttribute('data-screen', 'map');
    expect((await saved(page)).hp - hp).toBe(shown);
  }
});

test('a reload resumes the reward and the rest screens with the same choices (AC4)', async ({ page }) => {
  await page.setViewportSize(PLAY);
  await useTheme(page, 'light');
  await seed(page, 'reward');
  await expectReward(page);
  const offer = await page.locator('.slice-reward-card').evaluateAll((all) => all.map((e) => e.getAttribute('aria-label')));
  await page.reload();
  await page.locator('#slice-root').getByRole('button', { name: '繼續爬塔' }).click();
  await expectReward(page);
  expect(await page.locator('.slice-reward-card').evaluateAll((all) => all.map((e) => e.getAttribute('aria-label')))).toEqual(offer);

  await seed(page, 'rest');
  await expect(page.locator('main')).toHaveAttribute('data-screen', 'rest');
  await expect(page.locator('.slice-hp-value')).toHaveText('10 / 40');
  await expect(page.locator('text[data-slot="heal"]')).toHaveText('+16');
  await page.reload();
  await page.locator('#slice-root').getByRole('button', { name: '繼續爬塔' }).click();
  await expect(page.locator('main')).toHaveAttribute('data-screen', 'rest');
  await expect(page.locator('text[data-slot="heal"]')).toHaveText('+16');
  await page.getByRole('button', { name: REST_HEAL }).click();
  expect(await saved(page)).toMatchObject({ phase: 'map', hp: 26, step: 4 });
});

/** Reach each VS-09 screen for the theme; `at` runs on each. */
async function eachScreen(page: Page, theme: 'light' | 'dark', at: (state: string) => Promise<void>) {
  await useTheme(page, theme);
  await seed(page, 'reward');
  await at('reward');
  // Near max 生命, so the badge shows the capped heal (+5, not +16).
  await seed(page, 'rest', 35);
  await expect(page.locator('text[data-slot="heal"]')).toHaveText('+5');
  await at('rest');
  const openAdult = async () => {
    await page.locator('[data-end="adult"] summary').click();
    await expect(page.locator('[data-end="adult"]')).toHaveAttribute('open', '');
  };
  await seed(page, 'keepsake');
  await page.locator('.slice-reward-card').first().click();
  await expect(page.locator('main')).toHaveAttribute('data-ending', 'win');
  await expect(page.locator('.slice-sticker')).toHaveCount(8);
  await at('end-win');
  await openAdult();
  await at('end-win-adult');
  await page.getByRole('button', { name: PLAY_AGAIN }).click();
  await expect(page.locator('main')).toHaveAttribute('data-screen', 'map');
  await at('restart');
  await seed(page, 'fight2');
  for (let i = 0; i < 20 && (await page.locator('[data-battle="end-turn"]').count()); i++) {
    await page.locator('[data-battle="end-turn"]').click();
  }
  await expect(page.locator('main')).toHaveAttribute('data-ending', 'faint');
  await expect(page.locator('.slice-sticker').first()).toBeVisible();
  await at('end-faint');
  await openAdult();
  await at('end-faint-adult');
  await seed(page, 'fight1');
  await page.locator('[data-battle="end-turn"]').click();
  await expect(page.locator('main')).toHaveAttribute('data-ending', 'faint');
  await expect(page.locator('[data-end="praise"]')).toHaveText(PRAISE_NONE);
  await at('end-zero-closed');
  await openAdult();
  await at('end-zero');
}

for (const theme of ['light', 'dark'] as const) {
  test(`every VS-09 screen fits, with 48×44 buttons and child copy (${theme})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await eachScreen(page, theme, async (state) => {
      if (state === 'restart') return;
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      for (const viewport of VIEWPORTS) {
        await page.setViewportSize(viewport);
        await waitForFiniteAnimations(page);
        const where = `${state} ${viewport.width}x${viewport.height} ${theme}`;
        await expect.poll(() => layoutProblems(page), { message: where }).toEqual([]);
        expect(await smallButtons(page), where).toEqual([]);
        await childCopy(page);
      }
      await page.setViewportSize(PLAY);
    });
  });
}

test('the campfire breathes, and holds still under reduced motion', async ({ page }) => {
  await page.clock.install();
  await page.setViewportSize(PLAY);
  await useTheme(page, 'light');
  await seed(page, 'rest');
  const flame = page.locator('svg.slice-campfire g[data-node="flame"]');
  const read = () => flame.getAttribute('transform');
  const a = await read();
  await expect.poll(read).not.toBe(a);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(read).toBe('translate(160 188) rotate(0) scale(1 1)');
  const still = await read();
  await page.clock.runFor(300);
  expect(await read()).toBe(still);
});

test('screenshots for review (only with SHOTS_DIR)', async ({ page }) => {
  const dir = process.env.SHOTS_DIR;
  test.skip(!dir, 'set SHOTS_DIR to save screenshots');
  test.setTimeout(180_000);
  // Reduced motion: the campfire flame holds its static pose, so captures repeat.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const shots = new Set(['reward', 'rest', 'end-win', 'end-win-adult', 'restart', 'end-faint', 'end-zero']);
  for (const theme of ['light', 'dark'] as const) {
    await eachScreen(page, theme, async (state) => {
      if (!shots.has(state)) return;
      for (const viewport of SHOT_SIZES) {
        await page.setViewportSize(viewport);
        await waitForFiniteAnimations(page);
        await page.screenshot({ path: `${dir}/${state}-${viewport.width}x${viewport.height}-${theme}.png` });
      }
      await page.setViewportSize(PLAY);
    });
  }
});
