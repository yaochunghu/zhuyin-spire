import { test, expect, type Page } from '@playwright/test';

/* VS-06 cast panel. Flag on (?slice=1); fight 1 is slimePair (two 軟軟史萊姆). */

const VIEWPORTS = [
  { width: 1280, height: 720 },
  { width: 1024, height: 768 },
  { width: 844, height: 390 },
  { width: 640, height: 360 },
  { width: 390, height: 844 },
] as const;
const MODES = [
  { name: 'light', theme: 'light', scheme: 'dark', expected: 'light' },
  { name: 'dark', theme: 'dark', scheme: 'light', expected: 'dark' },
  { name: 'follow-light', theme: 'follow', scheme: 'light', expected: 'light' },
  { name: 'follow-dark', theme: 'follow', scheme: 'dark', expected: 'dark' },
] as const;
const RUN_KEY = 'zhuyin-spire-slice-run-v1';
const SETTINGS_KEY = 'zhuyin-spire-slice-settings-v1';
const PANEL = '[data-battle="cast"]';

interface SavedPrompt {
  answerTokens: string[];
  choiceTokens: string[];
  correctSpell: string;
  correctionText: string;
  mode: string;
  speechFallback: boolean;
  cue: { text: string; speechText: string; emoji: string };
}

async function useSettings(page: Page, theme: string) {
  await page.addInitScript(([key, value]) => {
    localStorage.setItem(key!, JSON.stringify({ theme: value, pencil: 'on' }));
  }, [SETTINGS_KEY, theme]);
}

async function openFight(page: Page, seed = 7) {
  await page.goto(`/?slice=1&seed=${seed}`);
  await page.evaluate((key) => localStorage.removeItem(key), RUN_KEY);
  await page.reload();
  await page.locator('#slice-root').getByRole('button', { name: '開始爬塔' }).click();
  await page.locator('[data-node="slimePair"]').click();
  await expect(page.locator('[data-screen="fight"] .slice-board')).toBeVisible();
}

/** Test-only read of the saved run (the panel saves after playCard). */
async function saved(page: Page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)!) as {
    phase: string;
    prompt: SavedPrompt | null;
    combat: { energy: number; hand: { uid: string }[]; discardPile: { uid: string }[]; pending: { uid: string } | null };
  }, RUN_KEY);
}

async function prompt(page: Page): Promise<SavedPrompt> {
  const run = await saved(page);
  if (!run.prompt) throw Error('no prompt saved');
  return run.prompt;
}

async function playFirstCard(page: Page, how: 'click' | 'tap' = 'click') {
  const card = page.locator('.slice-card:not(:disabled)').first();
  const uid = await card.getAttribute('data-uid');
  await card[how]();
  await expect(page.locator(PANEL)).toBeVisible();
  return uid!;
}

async function tapTokens(page: Page, tokens: string[], how: 'click' | 'tap' = 'click') {
  for (const token of tokens) {
    await page.locator(`${PANEL} .slice-cast-token[data-token="${token}"]:not(:disabled)`).first()[how]();
  }
}

/** A wrong sequence of the right length, built from the bank. */
function wrongSequence(p: SavedPrompt): string[] {
  const pool = [...p.choiceTokens];
  const out: string[] = [];
  for (const want of p.answerTokens) {
    const pick = pool.find((t) => t !== want) ?? pool[0]!;
    pool.splice(pool.indexOf(pick), 1);
    out.push(pick);
  }
  return out;
}

async function enemyHp(page: Page): Promise<number[]> {
  return page.locator('[data-enemy-hp]').evaluateAll((all) => all.map((e) => Number((e.textContent ?? '').split('/')[0])));
}

/** Answer the open cast correctly by clicks and wait for the board. */
async function answerRight(page: Page) {
  await tapTokens(page, (await prompt(page)).answerTokens);
  await page.locator(`${PANEL} [data-battle="submit"]`).click();
  await expect(page.locator(PANEL)).toHaveCount(0);
}

test.describe('touch', () => {
  test.use({ hasTouch: true });

  test('a cast by touch: right → sparkle → then the board updates', async ({ page }) => {
    await openFight(page);
    const before = await enemyHp(page);
    await page.locator('.slice-card[data-frame="attack"]:not(:disabled)').first().tap();
    const panel = page.locator(PANEL);
    await expect(panel).toHaveAttribute('role', 'dialog');
    await expect(panel).toHaveAttribute('aria-modal', 'true');
    await expect(panel).not.toHaveAttribute('data-fx', /./);
    const p = await prompt(page);
    await tapTokens(page, p.answerTokens, 'tap');
    await expect(panel.locator('.slice-cast-slot[data-filled="true"]')).toHaveCount(p.answerTokens.length);
    await panel.locator('[data-battle="submit"]').tap();
    // The run already changed, but the board waits for the right FX.
    await expect(panel).toHaveAttribute('data-fx', 'right');
    await expect(page.locator('.slice-cast-fx[data-fx-kind="right"]')).toBeVisible();
    expect(await enemyHp(page)).toEqual(before);
    await expect(panel).toHaveCount(0);
    const after = await enemyHp(page);
    expect(after.reduce((a, b) => a + b)).toBeLessThan(before.reduce((a, b) => a + b));
    expect((await saved(page)).prompt).toBeNull();
  });
});

test('a cast by keyboard alone: Tab, arrows, Space/Enter; focus returns to the hand', async ({ page }) => {
  await openFight(page);
  await expect(page.locator('h2')).toBeFocused();
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    if (await page.evaluate(() => document.activeElement?.classList.contains('slice-card') ?? false)) break;
  }
  const blockBefore = Number(await page.locator('[data-hero-block]').textContent());
  const hpBefore = await enemyHp(page);
  await page.keyboard.press('Enter');
  await expect(page.locator(PANEL)).toBeVisible();
  // Focus starts on the first token.
  await expect(page.locator(`${PANEL} .slice-cast-token`).first()).toBeFocused();
  // Escape does nothing: there is no skip.
  await page.keyboard.press('Escape');
  await expect(page.locator(PANEL)).toBeVisible();
  const p = await prompt(page);
  for (const [i, token] of p.answerTokens.entries()) {
    for (let k = 0; k < 12; k++) {
      const at = await page.evaluate(() => (document.activeElement as HTMLElement).dataset.token);
      if (at === token) break;
      await page.keyboard.press('ArrowRight');
    }
    expect(await page.evaluate(() => (document.activeElement as HTMLElement).dataset.token)).toBe(token);
    await page.keyboard.press(i % 2 ? 'Enter' : 'Space');
  }
  await expect(page.locator(`${PANEL} [data-battle="submit"]`)).toBeFocused();
  const ring = await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle);
  expect(ring).not.toBe('none');
  await page.keyboard.press('Enter');
  await expect(page.locator(PANEL)).toHaveCount(0);
  const changed = Number(await page.locator('[data-hero-block]').textContent()) > blockBefore
    || (await enemyHp(page)).reduce((a, b) => a + b) < hpBefore.reduce((a, b) => a + b);
  expect(changed).toBe(true);
  const active = await page.evaluate(() => (document.activeElement as HTMLElement).className + (document.activeElement as HTMLElement).dataset.battle);
  expect(active).toMatch(/slice-card|end-turn/);
});

test('Tab reaches ⌫ 🗑️ ✓ and 💡 inside the panel; the board behind is inert', async ({ page }) => {
  await openFight(page);
  await playFirstCard(page);
  const seen = new Set<string>();
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate(() => {
      const e = document.activeElement as HTMLElement;
      return { inPanel: !!e.closest('[data-battle="cast"]'), label: e.getAttribute('aria-label') ?? '', onBoard: !!e.closest('.slice-board, .slice-hand') };
    });
    expect(info.onBoard).toBe(false);
    if (info.inPanel) seen.add(info.label);
  }
  expect([...seen]).toEqual(expect.arrayContaining(['再聽一次', '家長協助（顯示完整拼法，本場一次）']));
  await tapTokens(page, [(await prompt(page)).choiceTokens[0]!]);
  for (const name of ['倒退', '清空']) await expect(page.getByRole('button', { name, exact: true })).toBeEnabled();
  await page.getByRole('button', { name: '倒退', exact: true }).click();
  await expect(page.locator(`${PANEL} .slice-cast-slot[data-filled="true"]`)).toHaveCount(0);
  await expect(page.getByRole('button', { name: '送出', exact: true })).toBeDisabled();
});

test('wrong answer: gentle FX aimed at the revealed answer, card and Energy spent, no retry', async ({ page }) => {
  await openFight(page);
  const energyBefore = (await saved(page)).combat.energy;
  const uid = await playFirstCard(page);
  const p = await prompt(page);
  await tapTokens(page, wrongSequence(p));
  await page.locator(`${PANEL} [data-battle="submit"]`).click();
  const panel = page.locator(PANEL);
  await expect(panel).toHaveAttribute('data-fx', /wrong|done/);
  const fx = page.locator('.slice-cast-fx[data-fx-kind="wrong"]');
  await expect(fx).toBeVisible();
  // The right answer is shown as text where the attempt was.
  await expect(panel.locator('[data-cast="answer-label"]')).toHaveText('💡 正確答案');
  await expect(panel.locator('[data-cast="reveal"] .slice-cast-slot')).toHaveText(p.answerTokens);
  await expect(panel.locator('[data-cast="reveal"]')).toHaveAttribute('aria-label', `💡 正確答案 ${p.correctSpell}`);
  // Spent at once in the run: card in the discard, Energy down, no prompt, no 再算一次.
  const run = await saved(page);
  expect(run.prompt).toBeNull();
  expect(run.combat.hand.some((c) => c.uid === uid)).toBe(false);
  expect(run.combat.discardPile.some((c) => c.uid === uid)).toBe(true);
  expect(run.combat.energy).toBeLessThan(energyBefore);
  await expect(panel.locator('[data-battle="again"]')).toHaveCount(0);
  await expect(panel.locator('.slice-cast-token:not(:disabled)')).toHaveCount(0);
  // The arrowhead points at the revealed answer.
  await expect(panel).toHaveAttribute('data-fx', 'done');
  const aim = await page.evaluate(() => {
    const head = document.querySelector<SVGGElement>('.slice-cast-fx g[data-node="head"]')!;
    const m = head.getScreenCTM()!;
    const r = document.querySelector('[data-cast="reveal"]')!.getBoundingClientRect();
    const toAnswer = Math.atan2(r.top + r.height / 2 - m.f, r.left + r.width / 2 - m.e);
    const pointing = Math.atan2(m.b, m.a);
    let diff = ((toAnswer - pointing) * 180) / Math.PI;
    diff = ((diff % 360) + 540) % 360 - 180;
    return diff;
  });
  expect(Math.abs(aim)).toBeLessThan(25);
  // The reveal waits for 繼續 ▶ (no timer), a primary-sized control.
  const next = panel.getByRole('button', { name: '繼續 ▶' });
  await expect(next).toBeFocused();
  const box = (await next.boundingBox())!;
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(64);
  await next.click();
  await expect(panel).toHaveCount(0);
  expect(await page.locator(`.slice-card[data-uid="${uid}"]`).count()).toBe(0);
  await expect(page.locator('[data-energy]')).toHaveText(`${run.combat.energy} / 3`);
});

test('💡 shows the full spelling once, then its face is off and the button disabled', async ({ page }) => {
  await openFight(page);
  await playFirstCard(page);
  const p = await prompt(page);
  const hint = page.locator(`${PANEL} [data-battle="hint"]`);
  await expect(hint).toHaveAttribute('data-pose', 'available');
  await expect(hint.locator('svg')).toHaveAttribute('data-pose', 'available');
  await expect(page.locator('[data-cast="hint-answer"]')).toHaveCount(0);
  await hint.click();
  await expect(page.locator('[data-cast="hint-answer"]')).toHaveText(`答案：${p.correctionText}`);
  await expect(hint).toBeDisabled();
  await expect(hint).toHaveAttribute('data-pose', 'off');
  await expect(hint).toHaveAttribute('aria-label', '家長協助已用完');
  // The next token to tap is lit (VS-A06 hint face).
  await expect(page.locator(`${PANEL} .slice-cast-token[data-state="hint"]`)).toHaveAttribute('data-token', p.answerTokens[0]!);
  await answerRight(page);
  await playFirstCard(page);
  await expect(page.locator(`${PANEL} [data-battle="hint"]`)).toBeDisabled();
  await expect(page.locator(`${PANEL} [data-battle="hint"]`)).toHaveAttribute('data-pose', 'off');
  await expect(page.locator('[data-cast="hint-answer"]')).toHaveCount(0);
});

test.describe('read-aloud fallback', () => {
  test('no Web Speech and no clips: the adult line shows in the speaker slot with the word', async ({ page }) => {
    await page.addInitScript(() => {
      delete (window as unknown as Record<string, unknown>).speechSynthesis;
      delete (Window.prototype as unknown as Record<string, unknown>).speechSynthesis;
    });
    await page.route('**/*.mp3', (route) => route.abort());
    await openFight(page);
    expect(await page.evaluate(() => 'speechSynthesis' in window)).toBe(false);
    await playFirstCard(page);
    const p = await prompt(page);
    const line = page.locator(`${PANEL} [data-cast="read-aloud"]`);
    await expect(line).toBeVisible();
    await expect(line).toHaveText(`請大人念：「${p.cue.text}」`);
    await expect(page.locator(`${PANEL} .slice-cast-speaker svg`)).toHaveAttribute('data-pose', 'unavailable');
    // The line sits inside the speaker's readAloud slot, beside the 🔊 button.
    const [speaker, text] = await Promise.all([
      page.locator(`${PANEL} .slice-cast-speaker`).boundingBox(), line.boundingBox(),
    ]);
    expect(text!.x).toBeGreaterThan(speaker!.x);
    expect(text!.x + text!.width).toBeLessThanOrEqual(speaker!.x + speaker!.width + 0.5);
  });

  test('Web Speech with no voice and clips failing: the speech-fallback event shows the line', async ({ page }) => {
    await page.addInitScript(() => {
      const synth = window.speechSynthesis;
      if (synth) Object.defineProperty(synth, 'getVoices', { value: () => [] });
    });
    await page.route('**/*.mp3', (route) => route.abort());
    await openFight(page);
    await playFirstCard(page);
    const p = await prompt(page);
    const line = page.locator(`${PANEL} [data-cast="read-aloud"]`);
    await expect(line).toBeVisible({ timeout: 8_000 });
    await expect(line).toContainText(p.cue.text);
    await expect(page.locator(`${PANEL} .slice-cast-speaker svg`)).toHaveAttribute('data-pose', 'unavailable');
  });
});

test('the picture shows only in picture mode (recognize), never in listen modes', async ({ page }) => {
  // A run whose casts favour listen: words with a 老師 clip stay listen, others fall back to recognize.
  await page.goto('/?slice=1&seed=3');
  await page.evaluate(async (key) => {
    localStorage.removeItem(key);
    const load = (path: string) => import(/* @vite-ignore */ path);
    const run = await load('/src/slice/run/run.ts');
    const save = await load('/src/slice/run/save.ts');
    const profiles = await load('/src/game/profiles.ts');
    const preferences = profiles.defaultCastingPreferences();
    preferences.modeWeights = { recognize: 30, listen: 50, listenHard: 20 };
    const s = run.createSliceRun(3, { preferences });
    run.startRun(s);
    if (!save.saveSliceRun(s)) throw Error('seed run did not save');
  }, RUN_KEY);
  await page.reload();
  await page.locator('#slice-root').getByRole('button', { name: '繼續爬塔' }).click();
  await page.locator('[data-node="slimePair"]').click();
  const modes = new Set<string>();
  for (let i = 0; i < 40 && modes.size < 2; i++) {
    if ((await saved(page)).phase !== 'fight') break;
    const card = page.locator('.slice-card:not(:disabled)').first();
    if (!(await card.count())) {
      await page.locator('[data-battle="end-turn"]').click();
      continue;
    }
    await card.click();
    const p = await prompt(page);
    const panel = page.locator(PANEL);
    await expect(panel).toHaveAttribute('data-mode', p.mode);
    if (p.mode === 'recognize') {
      await expect(panel.locator('[data-cast="picture"]')).toBeVisible();
      await expect(panel.locator('[data-cast="picture"] [data-slot="picture"]')).toHaveText(p.cue.emoji);
      await expect(panel.locator('[data-cast="word"]')).toHaveText(p.cue.text);
      modes.add('picture');
    } else {
      await expect(panel.locator('[data-cast="picture"]')).toHaveCount(0);
      await expect(panel.locator('[data-cast="kid"]')).toHaveText('👂 拼注音');
      expect(await panel.textContent()).not.toContain(p.cue.emoji);
      modes.add('listen');
    }
    await answerRight(page);
  }
  expect([...modes].sort()).toEqual(['listen', 'picture']);
});

/** Plays cards across seeds until the open panel's bank offers the tone mark (ˇ by default). */
async function openToneBank(page: Page, mark = 'ˇ'): Promise<boolean> {
  for (const seed of [7, 1, 2, 3, 4, 5, 6, 8, 9, 10]) {
    await openFight(page, seed);
    for (let i = 0; i < 12; i++) {
      if ((await saved(page)).phase !== 'fight') break;
      const card = page.locator('.slice-card:not(:disabled)').first();
      if (!(await card.count())) {
        await page.locator('[data-battle="end-turn"]').click();
        continue;
      }
      await card.click();
      if ((await prompt(page)).choiceTokens.includes(mark)) return true;
      await answerRight(page);
    }
  }
  return false;
}

/** Seed 1: plays cards until the open prompt is 們 / ˙ㄇㄣ (about the second card). */
async function openMen(page: Page): Promise<boolean> {
  await openFight(page, 1);
  for (let i = 0; i < 12; i++) {
    if ((await saved(page)).phase !== 'fight') break;
    const card = page.locator('.slice-card:not(:disabled)').first();
    if (!(await card.count())) {
      await page.locator('[data-battle="end-turn"]').click();
      continue;
    }
    await card.click();
    if ((await prompt(page)).answerTokens.join('') === '˙ㄇㄣ') return true;
    await answerRight(page);
  }
  return false;
}

/** Text, aria-label and fill of every answer slot in the open panel. */
async function slotInfo(page: Page) {
  return page.locator(`${PANEL} .slice-cast-slot`).evaluateAll((all) => all.map((e) => {
    const s = getComputedStyle(e);
    return {
      text: e.textContent ?? '', label: e.getAttribute('aria-label'), role: e.getAttribute('role'),
      filled: (e as HTMLElement).dataset.filled === 'true',
      border: s.borderTopStyle, bg: s.backgroundColor, w: e.getBoundingClientRect().width, h: e.getBoundingClientRect().height,
    };
  }));
}

test('empty answer slots: no · or ˙ placeholder, dashed with no fill, labelled 空格; filled slots unchanged', async ({ page }) => {
  expect(await openMen(page), 'the 們 prompt at seed 1').toBe(true);
  expect((await prompt(page)).answerTokens).toEqual(['˙', 'ㄇ', 'ㄣ']);
  const fresh = await slotInfo(page);
  expect(fresh).toHaveLength(3);
  for (const s of fresh) {
    expect(s.text).toBe('');
    expect(s.text).not.toMatch(/[·˙]/);
    expect(s.label).toBe('空格');
    expect(s.role).toBe('img');
    expect(s.border).toBe('dashed');
    expect(s.bg).toBe('rgba(0, 0, 0, 0)');
  }
  await tapTokens(page, ['˙', 'ㄇ']);
  const one = await slotInfo(page);
  expect(one.map((s) => s.text)).toEqual(['˙', 'ㄇ', '']);
  for (const s of one.filter((x) => x.filled)) {
    expect(s.label).not.toBe('空格');
    expect(s.border).toBe('solid');
    expect(s.bg).not.toBe('rgba(0, 0, 0, 0)');
  }
  const empty = one[2]!;
  expect(empty.filled).toBe(false);
  expect(empty.text).not.toMatch(/[·˙]/);
  expect(empty.label).toBe('空格');
  expect(empty.role).toBe('img');
  expect(empty.border).toBe('dashed');
  expect(empty.bg).toBe('rgba(0, 0, 0, 0)');
  // Same box whether empty or filled.
  expect(Math.abs(empty.w - one[1]!.w)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(empty.h - one[1]!.h)).toBeLessThanOrEqual(0.5);
});

test('tone glyph ˇ: real U+02C7, fixed ≤ 32px, weight 600, nudged 5 units down, same size idle and selected (only a 2-unit drop)', async ({ page }) => {
  expect(await openToneBank(page), 'a bank with ˇ').toBe(true);
  const measure = () => page.evaluate(() => {
    const b = document.querySelector<HTMLButtonElement>('[data-battle="cast"] .slice-cast-token[data-token="ˇ"]')!;
    const glyph = b.querySelector<HTMLElement>('.slice-cast-slottext')!;
    const range = document.createRange();
    range.selectNodeContents(glyph);
    const r = range.getBoundingClientRect();
    const s = getComputedStyle(glyph);
    return {
      text: glyph.textContent, state: b.dataset.state, kind: b.dataset.kind, fontSize: parseFloat(s.fontSize),
      family: s.fontFamily, transform: s.transform, role: glyph.style.color, weight: s.fontWeight,
      x: r.left, y: r.top, w: r.width, h: r.height, face: b.getBoundingClientRect().height,
    };
  });
  /** Ink top with the tone nudge removed (the pre-polish position). */
  const unnudgedY = () => page.evaluate(() => {
    const glyph = document.querySelector<HTMLElement>('[data-battle="cast"] .slice-cast-token[data-token="ˇ"] .slice-cast-slottext')!;
    glyph.style.setProperty('--tone-nudge', '0');
    const range = document.createRange();
    range.selectNodeContents(glyph);
    const y = range.getBoundingClientRect().top;
    glyph.style.setProperty('--tone-nudge', '5');
    return y;
  });
  const idle = await measure();
  expect(idle.text).toBe('ˇ');
  expect(idle.text).not.toMatch(/[Vv]/);
  expect(idle.kind).toBe('tone');
  expect(idle.state).toBe('idle');
  expect(idle.fontSize).toBeLessThanOrEqual(32);
  expect(idle.family).toContain('Noto Sans CJK TC');
  expect(idle.weight).toBe('600');
  // TONE_GLYPH_NUDGE: the ink sits 5 token units (k = face px / 54) lower than without it.
  const k = idle.face / 54;
  expect(Math.abs(idle.y - (await unnudgedY()) - 5 * k)).toBeLessThanOrEqual(0.5);
  await page.locator(`${PANEL} .slice-cast-token[data-token="ˇ"]`).click();
  const selected = await measure();
  expect(selected.state).toBe('selected');
  expect(selected.weight).toBe('600');
  expect(selected.fontSize).toBe(idle.fontSize);
  expect(Math.abs(selected.w - idle.w)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(selected.h - idle.h)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(selected.x - idle.x)).toBeLessThanOrEqual(0.5);
  // selectedOffset [0, 2] in the token's units, on top of the nudge.
  expect(Math.abs(selected.y - idle.y - 2 * k)).toBeLessThanOrEqual(0.5);
  // Tapping fills the next answer slot; a filled tone slot is 600 too, initials and finals stay 700.
  const slotWeights = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-battle="cast"] .slice-cast-slot[data-filled="true"]')]
    .map((el) => ({ text: el.textContent, kind: el.dataset.kind ?? '', weight: getComputedStyle(el).fontWeight })));
  expect(slotWeights).toContainEqual({ text: 'ˇ', kind: 'tone', weight: '600' });
  for (const w of slotWeights.filter((x) => x.kind !== 'tone')) expect(w.weight).toBe('700');
  // Role ink.onPrimary on the gold selected face, ink otherwise (VS-A06 stateRoles).
  expect(idle.role).toBe('var(--r-ink)');
  expect(selected.role).toBe('var(--r-ink-onPrimary)');
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/cast-tone-selected.png` });
});

/** Padding, --tone-nudge, size, weight and ink vs box middles of every filled answer slot. */
async function filledSlotNudges(page: Page) {
  return page.locator(`${PANEL} .slice-cast-slot[data-filled="true"]`).evaluateAll((all) => all.map((e) => {
    const s = getComputedStyle(e);
    const range = document.createRange();
    range.selectNodeContents(e);
    const ink = range.getBoundingClientRect();
    const box = e.getBoundingClientRect();
    return {
      text: e.textContent ?? '', kind: (e as HTMLElement).dataset.kind ?? '', padTop: parseFloat(s.paddingTop),
      nudge: s.getPropertyValue('--tone-nudge').trim(), fontSize: parseFloat(s.fontSize), weight: s.fontWeight,
      inkMid: ink.top + ink.height / 2, boxMid: box.top + box.height / 2, boxH: box.height,
    };
  }));
}

test('filled tone slot ˙: no padding nudge, same size and weight as before', async ({ page }) => {
  expect(await openMen(page), 'the 們 prompt at seed 1').toBe(true);
  await tapTokens(page, ['˙', 'ㄇ']);
  const [dot, m] = await filledSlotNudges(page);
  expect(dot!.text).toBe('˙');
  expect(dot!.kind).toBe('tone');
  expect(dot!.nudge).toBe('0');
  expect(Math.abs(dot!.padTop)).toBeLessThanOrEqual(0.5);
  // Size unchanged (the 1.75rem slot size, same as ㄇ); weight 600 like every tone slot.
  expect(m!.text).toBe('ㄇ');
  expect(dot!.fontSize).toBe(m!.fontSize);
  expect(dot!.fontSize).toBe(28);
  expect(dot!.weight).toBe('600');
  // The line box is centered, not pushed into the lower third of the slot.
  expect(Math.abs(dot!.inkMid - dot!.boxMid)).toBeLessThanOrEqual(0.5);
});

for (const mark of ['ˊ', 'ˇ', 'ˋ']) {
  test(`filled tone slot ${mark}: keeps the +5 padding nudge`, async ({ page }) => {
    expect(await openToneBank(page, mark), `a bank with ${mark}`).toBe(true);
    await tapTokens(page, [mark]);
    const slot = (await filledSlotNudges(page)).find((s) => s.text === mark)!;
    expect(slot.kind).toBe('tone');
    expect(slot.nudge).toBe('5');
    expect(slot.weight).toBe('600');
    expect(Math.abs(slot.padTop - (2 * 5 / 32) * slot.fontSize)).toBeLessThanOrEqual(0.5);
  });
}

/** Overflow, outside-the-viewport and overlapping boxes inside the open panel. */
async function panelProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const problems: string[] = [];
    const root = document.documentElement;
    const vw = root.clientWidth;
    const vh = root.clientHeight;
    if (root.scrollWidth > vw) problems.push(`scrollWidth ${root.scrollWidth} > ${vw}`);
    const panel = document.querySelector<HTMLElement>('[data-battle="cast"]')!;
    // The panel never scrolls (overflow: hidden): every piece of content must sit inside it.
    if (getComputedStyle(panel).overflowY !== 'hidden') problems.push('panel can scroll');
    const inner = panel.getBoundingClientRect();
    const sel = ':is(button, .slice-cast-kid, .slice-cast-slot, [data-cast="read-aloud"], .slice-cast-picture-slot, [data-cast="picture"], .slice-cast-hint-answer, .slice-cast-speaker)';
    const name = (e: Element) => `${e.tagName.toLowerCase()}.${e.getAttribute('class')}「${(e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 12)}」`;
    const boxes = [...panel.querySelectorAll<HTMLElement>(sel)].flatMap((e) => {
      const r = e.getBoundingClientRect();
      if (!r.width || !r.height || e.hidden || getComputedStyle(e).visibility === 'hidden') return [];
      return [{ e, r }];
    });
    for (const { e, r } of boxes) {
      if (r.left < -0.5 || r.top < -0.5 || r.right > vw + 0.5 || r.bottom > vh + 0.5) problems.push(`${name(e)} outside viewport`);
      if (r.left < inner.left - 0.5 || r.top < inner.top - 0.5 || r.right > inner.right + 0.5 || r.bottom > inner.bottom + 0.5) {
        problems.push(`${name(e)} outside the panel`);
      }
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
    return problems;
  });
}

async function hitTargets(page: Page) {
  return page.evaluate(() => {
    const size = (e: Element) => {
      const r = e.getBoundingClientRect();
      return { label: e.getAttribute('aria-label') ?? e.textContent ?? '', w: r.width, h: r.height };
    };
    const panel = document.querySelector('[data-battle="cast"]')!;
    return {
      tokens: [...panel.querySelectorAll('.slice-cast-token')].map(size),
      primary: [...panel.querySelectorAll('[data-battle="submit"], [data-battle="clear"], [data-battle="back"], [data-battle="hint"], [data-cast="speaker"], [data-battle="again"]')].map(size),
    };
  });
}

for (const viewport of VIEWPORTS) {
  for (const mode of MODES) {
    test(`AC7 panel fits at ${viewport.width}x${viewport.height} ${mode.name}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ colorScheme: mode.scheme });
      await useSettings(page, mode.theme);
      await openFight(page);
      await expect(page.locator('html')).toHaveAttribute('data-theme', mode.expected);
      await playFirstCard(page);
      expect(await panelProblems(page), 'as opened').toEqual([]);
      // Then the fullest state: hint used (its answer line shows) and every slot filled.
      await page.locator(`${PANEL} [data-battle="hint"]`).click();
      await tapTokens(page, (await prompt(page)).answerTokens);
      expect(await panelProblems(page), 'hint used, slots full').toEqual([]);
      const { tokens, primary } = await hitTargets(page);
      expect(tokens.length).toBeGreaterThan(3);
      for (const t of tokens) expect(Math.min(t.w, t.h), `token ${t.label}`).toBeGreaterThanOrEqual(48);
      expect(primary).toHaveLength(5);
      for (const t of primary) expect(Math.min(t.w, t.h), `primary ${t.label}`).toBeGreaterThanOrEqual(64);
      if (process.env.SHOTS_DIR && (mode.name === 'light' || mode.name === 'dark')) {
        await page.locator(`${PANEL} [data-battle="clear"]`).click();
        await page.screenshot({ path: `${process.env.SHOTS_DIR}/cast-${viewport.width}x${viewport.height}-${mode.name}.png` });
      }
    });
  }
}

test('AC7 wrong reveal also fits at every size (continue in place of the controls)', async ({ page }) => {
  for (const viewport of VIEWPORTS) {
    await page.setViewportSize(viewport);
    await openFight(page);
    await playFirstCard(page);
    await tapTokens(page, wrongSequence(await prompt(page)));
    await page.locator(`${PANEL} [data-battle="submit"]`).click();
    await expect(page.locator(PANEL)).toHaveAttribute('data-fx', 'done');
    expect(await panelProblems(page), `${viewport.width}x${viewport.height}`).toEqual([]);
  }
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  async function transforms(page: Page, kind: string) {
    return page.locator(`.slice-cast-fx[data-fx-kind="${kind}"] g[data-node]`).evaluateAll((gs) => gs.map((g) => g.getAttribute('transform')).join('|'));
  }

  test('both FX hold the static pose, with no animation', async ({ page }) => {
    await page.clock.install();
    await openFight(page);
    await playFirstCard(page);
    await tapTokens(page, (await prompt(page)).answerTokens);
    await page.locator(`${PANEL} [data-battle="submit"]`).click();
    const right = page.locator('.slice-cast-fx[data-fx-kind="right"]');
    await expect(right.locator('svg')).toHaveAttribute('data-pose', 'static');
    const first = await transforms(page, 'right');
    expect(await right.evaluate((e) => getComputedStyle(e).opacity)).toBe('1');
    await page.clock.runFor(150);
    if (await right.count()) expect(await transforms(page, 'right')).toBe(first);
    await expect(page.locator(PANEL)).toHaveCount(0);

    await playFirstCard(page);
    await tapTokens(page, wrongSequence(await prompt(page)));
    await page.locator(`${PANEL} [data-battle="submit"]`).click();
    await expect(page.locator(PANEL)).toHaveAttribute('data-fx', 'done');
    const wrong = page.locator('.slice-cast-fx[data-fx-kind="wrong"]');
    await expect(wrong.locator('svg')).toHaveAttribute('data-pose', 'static');
    const still = await transforms(page, 'wrong');
    await page.clock.runFor(150);
    expect(await transforms(page, 'wrong')).toBe(still);
  });
});

test('screenshots for review (only with SHOTS_DIR)', async ({ page }) => {
  await page.clock.install();
  const dir = process.env.SHOTS_DIR;
  test.skip(!dir, 'set SHOTS_DIR to save screenshots');
  await page.setViewportSize({ width: 1280, height: 720 });
  await useSettings(page, 'light');
  await openFight(page);
  await playFirstCard(page);
  await tapTokens(page, (await prompt(page)).answerTokens);
  await page.locator(`${PANEL} [data-battle="submit"]`).click();
  await expect(page.locator(PANEL)).toHaveAttribute('data-fx', 'right');
  await page.clock.runFor(280);
  await page.screenshot({ path: `${dir}/cast-right.png` });
  await expect(page.locator(PANEL)).toHaveCount(0);
  await playFirstCard(page);
  await tapTokens(page, wrongSequence(await prompt(page)));
  await page.locator(`${PANEL} [data-battle="submit"]`).click();
  await expect(page.locator(PANEL)).toHaveAttribute('data-fx', 'done');
  await page.screenshot({ path: `${dir}/cast-wrong.png` });
});

test('screenshot: read-aloud fallback (only with SHOTS_DIR)', async ({ page }) => {
  const dir = process.env.SHOTS_DIR;
  test.skip(!dir, 'set SHOTS_DIR to save screenshots');
  await page.addInitScript(() => {
    delete (window as unknown as Record<string, unknown>).speechSynthesis;
    delete (Window.prototype as unknown as Record<string, unknown>).speechSynthesis;
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await useSettings(page, 'light');
  await openFight(page);
  await playFirstCard(page);
  await expect(page.locator(`${PANEL} [data-cast="read-aloud"]`)).toBeVisible();
  await page.screenshot({ path: `${dir}/cast-fallback.png` });
});

test('screenshot: selected ˇ at 640x360 and 390x844 (only with SHOTS_DIR)', async ({ page }) => {
  const dir = process.env.SHOTS_DIR;
  test.skip(!dir, 'set SHOTS_DIR to save screenshots');
  await useSettings(page, 'light');
  for (const [w, h] of [[640, 360], [390, 844]] as const) {
    await page.setViewportSize({ width: w, height: h });
    expect(await openToneBank(page), 'a bank with ˇ').toBe(true);
    await page.locator(`${PANEL} .slice-cast-token[data-token="ˇ"]`).click();
    await expect(page.locator(`${PANEL} .slice-cast-token[data-token="ˇ"]`)).toHaveAttribute('data-state', 'selected');
    await expect(page.locator(`${PANEL} .slice-cast-slot[data-kind="tone"]`)).toHaveText('ˇ');
    await page.screenshot({ path: `${dir}/cast-tone-selected-${w}x${h}.png` });
  }
});

test('screenshot: 們 ˙ㄇㄣ with one empty slot at 640x360 and 390x844 (only with SHOTS_DIR)', async ({ page }) => {
  const dir = process.env.SHOTS_DIR;
  test.skip(!dir, 'set SHOTS_DIR to save screenshots');
  await useSettings(page, 'light');
  for (const [w, h] of [[640, 360], [390, 844]] as const) {
    await page.setViewportSize({ width: w, height: h });
    expect(await openMen(page), 'the 們 prompt at seed 1').toBe(true);
    await tapTokens(page, ['˙', 'ㄇ']);
    await expect(page.locator(`${PANEL} .slice-cast-slot:not([data-filled])`)).toHaveCount(1);
    await page.screenshot({ path: `${dir}/cast-empty-slot-after-${w}x${h}.png` });
  }
});

test('screenshot: 們 filled ˙ without the tone nudge at 640x360 and 390x844 (only with SHOTS_DIR)', async ({ page }) => {
  const dir = process.env.SHOTS_DIR;
  test.skip(!dir, 'set SHOTS_DIR to save screenshots');
  await useSettings(page, 'light');
  for (const [w, h] of [[640, 360], [390, 844]] as const) {
    await page.setViewportSize({ width: w, height: h });
    expect(await openMen(page), 'the 們 prompt at seed 1').toBe(true);
    await tapTokens(page, ['˙', 'ㄇ']);
    await expect(page.locator(`${PANEL} .slice-cast-slot:not([data-filled])`)).toHaveCount(1);
    await expect(page.locator(`${PANEL} .slice-cast-slot[data-kind="tone"]`)).toHaveText('˙');
    await page.screenshot({ path: `${dir}/cast-tone-dot-after-${w}x${h}.png` });
  }
});
