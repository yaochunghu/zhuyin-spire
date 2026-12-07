import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { waitForFiniteAnimations } from './waitForFiniteAnimations';

/* VS-12 dark/pencil sweep: AC7, AC9, AC10 and AC14 on every slice screen, plus the pencil frame-rate fallback. Flag on (?slice=1). */

const SETTINGS = 'zhuyin-spire-slice-settings-v1';
const RUN_KEY = 'zhuyin-spire-slice-run-v1';
const SEED = 7;
const VIEWPORTS = [{ width: 640, height: 360 }, { width: 844, height: 390 }, { width: 1280, height: 720 }, { width: 390, height: 844 }, { width: 1024, height: 768 }];
const SHOT_SIZES = [{ width: 390, height: 844 }, { width: 640, height: 360 }];
const PLAY = { width: 1280, height: 720 };
/** Art review shots, fps.json and the contrast screenshots go here when set (never committed). */
const SHOTS_DIR = process.env.VS12_SHOTS_DIR;
const roleTable = JSON.parse(readFileSync('src/slice/render/roles.json', 'utf8')) as {
  roles: { css: string; light: string; dark: string; alpha?: Record<string, number> }[];
};
const SCREENS = ['title', 'map', 'fight', 'cast', 'boss', 'reward', 'rest', 'end-win', 'end-faint'] as const;
type Screen = (typeof SCREENS)[number];
type ThemeSetting = 'follow' | 'light' | 'dark';
type Pencil = 'on' | 'off';

/** Reach a screen with the given saved settings: real UI where it is quick, else the VS-08/VS-09 seeded save. */
async function open(page: Page, screen: Screen, theme: ThemeSetting, pencil: Pencil): Promise<void> {
  // Settings are read at boot: write them (and drop any earlier open's run), then load again.
  await navigating(page, () => page.goto(`/?slice=1&seed=${SEED}`));
  await page.evaluate(([key, value, run]) => { localStorage.setItem(key!, value!); localStorage.removeItem(run!); },
    [SETTINGS, JSON.stringify({ theme, pencil }), RUN_KEY]);
  await navigating(page, () => page.reload());
  const main = page.locator('#slice-root main');
  if (screen === 'title') {
    await expect(main).toHaveAttribute('data-screen', 'title');
  } else if (screen === 'map' || screen === 'fight' || screen === 'cast') {
    await page.locator('#slice-root').getByRole('button', { name: '開始爬塔' }).click();
    await expect(main).toHaveAttribute('data-screen', 'map');
    if (screen !== 'map') {
      await page.locator('[data-node="slimePair"]').click();
      await expect(main).toHaveAttribute('data-screen', 'fight');
      if (screen === 'cast') {
        await page.locator('.slice-card[data-frame="attack"]:not(:disabled)').first().click();
        await expect(page.locator('[data-battle="cast"]')).toBeVisible();
      }
    }
  } else {
    await seed(page, screen);
    if (screen === 'boss') await expect(page.locator('.slice-enemy[data-boss="true"]')).toHaveCount(1);
    else if (screen === 'reward') await expect(main).toHaveAttribute('data-screen', 'reward');
    else if (screen === 'rest') await expect(main).toHaveAttribute('data-screen', 'rest');
    else if (screen === 'end-win') {
      await page.locator('[data-reward="skip"]').click();
      await expect(main).toHaveAttribute('data-ending', 'win');
    } else {
      for (let i = 0; i < 20 && (await page.locator('[data-battle="end-turn"]').count()); i++) {
        await page.locator('[data-battle="end-turn"]').click();
      }
      await expect(main).toHaveAttribute('data-ending', 'faint');
    }
  }
  await page.evaluate(() => document.fonts.ready);
}

/**
 * The same real-module setup as slice-vs08/vs09 (run.ts, save.ts): play to a checkpoint, save, reload and
 * resume through 繼續爬塔. `end-win` stops at the boss reward (skip leads to the win ending); `end-faint`
 * is fight 1 restarting at 1 生命, so the next end turns faint.
 */
async function seed(page: Page, at: 'boss' | 'reward' | 'rest' | 'end-win' | 'end-faint') {
  await page.evaluate(async ([at, seed]) => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const r = await load('/src/slice/run/run.ts'); const save = await load('/src/slice/run/save.ts');
    const s = r.createSliceRun(seed); r.startRun(s);
    const win = () => { for (let i = 0; s.phase === 'fight' && i < 300; i++) {
      const c = s.combat; const card = c.hand.find((x: { defId: string }) => x.defId === 'bo' && c.energy >= 1);
      if (card) { const p = r.playCard(s, card.uid); r.answerCast(s, p.answerTokens); } else r.endTurn(s);
    } if (s.phase !== 'reward') throw Error('fight not won'); };
    if (at === 'end-faint') {
      r.chooseNode(s, 'slimePair');
      s.fightStart.hp = 1;
    } else {
      if (at === 'end-win') s.hp = s.maxHp = 1000;
      r.chooseNode(s, 'slimePair'); win();
      if (at !== 'reward') {
        r.pickReward(s, 'skip'); r.chooseNode(s, 'swarmFodder'); win(); r.pickReward(s, 'skip');
        r.chooseNode(s, 'slimeTriple'); win(); r.pickReward(s, 'skip');
        r.chooseNode(s, 'rest');
        if (at === 'rest') s.hp = 10;
        else {
          r.rest(s); r.chooseNode(s, 'boss');
          if (at === 'boss') s.fightStart.hp = s.fightStart.maxHp = 99;
          else win();
        }
      }
    }
    if (!save.saveSliceRun(s)) throw Error('save failed');
  }, [at, SEED] as const);
  await navigating(page, () => page.reload());
  await page.locator('#slice-root').getByRole('button', { name: '繼續爬塔' }).click();
}


const scopeOf = (screen: Screen) => (screen === 'cast' ? '[data-battle="cast"]' : '#slice-root main');

/**
 * AC7 "no overlap, no horizontal overflow", in the shape of layout-fit and slice-vs08 layoutProblems:
 * - the page never scrolls sideways (documentElement.scrollWidth ≤ innerWidth);
 * - every interactive control and every text node (an element that owns non-blank text, HTML or SVG)
 *   lies inside the viewport horizontally;
 * - no two of them intersect by more than 0.5 px in both axes unless one contains the other. Two text
 *   boxes on stacked lines (an HP line over a Block line, a card's two description lines) share the
 *   font's ascent/descent padding, so a text-vs-text hit must also cover over a quarter of the smaller
 *   box's height; that is real glyph-on-glyph overlap, padding is not.
 * Cards scroll inside the hand, so boxes there are clipped to it first. With the cast panel open the
 * board behind is covered by design: the check runs inside the panel.
 */
async function layoutProblems(page: Page, scope: string): Promise<string[]> {
  return page.evaluate((scope) => {
    const problems: string[] = [];
    const vw = window.innerWidth;
    const sw = document.documentElement.scrollWidth;
    if (sw > vw) problems.push(`scrollWidth ${sw} > ${vw}`);
    const root = document.querySelector(scope)!;
    const name = (e: Element) => `${e.tagName.toLowerCase()}.${e.getAttribute('class') ?? ''}「${(e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 12)}」`;
    const ownsText = (e: Element) => [...e.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim());
    const controls = new Set(root.querySelectorAll('button, input, select, textarea, summary, a[href], [role="button"]'));
    const texts = [...root.querySelectorAll('*')].filter(ownsText);
    const boxes = [...new Set([...controls, ...texts])].flatMap((e) => {
      const r = e.getBoundingClientRect();
      const style = getComputedStyle(e);
      if (!r.width || !r.height || style.visibility === 'hidden' || style.display === 'none') return [];
      const hand = e.closest('.slice-hand');
      const clip = hand && hand !== e ? hand.getBoundingClientRect() : null;
      const box = {
        left: Math.max(r.left, clip?.left ?? -Infinity), right: Math.min(r.right, clip?.right ?? Infinity),
        top: Math.max(r.top, clip?.top ?? -Infinity), bottom: Math.min(r.bottom, clip?.bottom ?? Infinity),
      };
      if (box.right - box.left <= 0.5 || box.bottom - box.top <= 0.5) return [];
      return [{ e, box, text: !controls.has(e) }];
    });
    for (const { e, box } of boxes) {
      if (box.left < -0.5 || box.right > vw + 0.5) problems.push(`${name(e)} outside viewport (${Math.round(box.left)}..${Math.round(box.right)} of ${vw})`);
    }
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]!;
        const b = boxes[j]!;
        if (a.e.contains(b.e) || b.e.contains(a.e)) continue;
        const x = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
        const y = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
        const minH = Math.min(a.box.bottom - a.box.top, b.box.bottom - b.box.top);
        if (x > 0.5 && y > 0.5 && !(a.text && b.text && y <= minH / 4)) problems.push(`${name(a.e)} overlaps ${name(b.e)} (${x.toFixed(1)}x${y.toFixed(1)})`);
      }
    }
    return problems;
  }, scope);
}

interface Glyph { key: string; tag: string; box: number[]; svg: boolean; font: string; filtered: string | null; drawn: boolean }

/**
 * AC9 glyph/number nodes: [data-glyph] (Art slots: card symbols, title name, chip numbers, cast lines)
 * plus every element that owns text with a 注音 symbol, tone mark, digit or + − = × (HP, Block,
 * Energy, intent numbers, answer tokens, counts). `filtered` names the first element from the glyph up
 * to <html> with a CSS or SVG filter; `drawn` is true when the glyph is not live text (the pencil only
 * ever draws <path>s, so a live text node cannot carry a pencil stroke).
 */
async function glyphs(page: Page, scope = '#slice-root'): Promise<Glyph[]> {
  return page.evaluate((scope) => {
    const GLYPH = /[ㄅ-ㄯㆠ-ㆿˊˇˋ˙0-9０-９+−=×]/;
    const root = document.querySelector(scope)!;
    const own = (e: Element) => [...e.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent!).join('').trim();
    const nodes = [...root.querySelectorAll('*')].filter((e) => e.hasAttribute('data-glyph') || GLYPH.test(own(e)));
    return nodes.flatMap((e, i) => {
      const r = e.getBoundingClientRect();
      if (!r.width || !r.height) return [];
      const style = getComputedStyle(e);
      let filtered: string | null = null;
      for (let a: Element | null = e; a && !filtered; a = a.parentElement) {
        const f = getComputedStyle(a).filter;
        if ((f && f !== 'none') || a.hasAttribute('filter')) filtered = `${a.tagName.toLowerCase()}.${a.getAttribute('class') ?? ''} ${f}`;
      }
      return [{
        key: `${i}:${e.tagName.toLowerCase()}:${(e.textContent ?? '').trim().slice(0, 16)}`,
        tag: e.tagName.toLowerCase(),
        box: [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 100) / 100),
        svg: !!e.closest('svg'),
        font: `${style.fontFamily} | ${style.fontSize} | ${style.fontWeight}`,
        filtered,
        drawn: !(e instanceof HTMLElement || e.tagName === 'text' || e.tagName === 'tspan'),
      }];
    });
  }, scope);
}

/** AC10 interactive controls, rounded to 1/100 px. */
async function controls(page: Page): Promise<{ key: string; box: number[] }[]> {
  return page.locator('#slice-root :is(button, input, select, textarea, summary, a[href], [role="button"])').evaluateAll((all) => all.flatMap((e, i) => {
    const r = e.getBoundingClientRect();
    return r.width && r.height ? [{ key: `${i}:${e.tagName.toLowerCase()}:${e.getAttribute('aria-label') ?? e.textContent?.trim().slice(0, 16)}`, box: [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 100) / 100) }] : [];
  }));
}

/** Pixels of each glyph box (CSS px, DPR 1 here) that differ between two full-page PNGs, decoded in the page. */
async function glyphPixelDiffs(page: Page, a: Buffer, b: Buffer, boxes: Glyph[]): Promise<string[]> {
  return page.evaluate(async ([a, b, boxes]) => {
    const load = async (b64: string) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0);
      return ctx;
    };
    const [x, y] = [await load(a), await load(b)];
    const out: string[] = [];
    for (const g of boxes) {
      const [l, t, w, h] = [Math.floor(g.box[0]!), Math.floor(g.box[1]!), Math.ceil(g.box[2]!) + 1, Math.ceil(g.box[3]!) + 1];
      const cw = Math.min(w, x.canvas.width - l);
      const ch = Math.min(h, x.canvas.height - t);
      if (l < 0 || t < 0 || cw <= 0 || ch <= 0) continue;
      const p = x.getImageData(l, t, cw, ch).data;
      const q = y.getImageData(l, t, cw, ch).data;
      let diff = 0;
      for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) diff++;
      if (diff) out.push(`${g.key} ${diff} channel values differ`);
    }
    return out;
  }, [a.toString('base64'), b.toString('base64'), boxes] as const);
}

/**
 * Console and page errors per page. open() and seed() navigate away from a live screen; WebKit then
 * reports the loads that navigation cancelled (a lazy module import, the 老師 voice clip) as errors
 * ("Importing a module script failed.", "... due to access control checks."). Those two messages are
 * dropped only while the test itself is navigating; every other error, and these outside a navigation,
 * still fails the test.
 */
const errorLogs = new WeakMap<Page, { errors: string[]; navigating: boolean }>();
const CANCELLED_LOAD = /TypeError: Importing a module script failed\.$|due to access control checks\.$/;

function watchErrors(page: Page): string[] {
  const log = { errors: [] as string[], navigating: false };
  errorLogs.set(page, log);
  const push = (text: string) => { if (!(log.navigating && CANCELLED_LOAD.test(text))) log.errors.push(text); };
  page.on('pageerror', (error) => push(`${error.name}: ${error.message}`));
  page.on('console', (message) => { if (message.type() === 'error') push(message.text()); });
  return log.errors;
}

async function navigating(page: Page, go: () => Promise<unknown>) {
  const log = errorLogs.get(page);
  if (log) log.navigating = true;
  try { await go(); } finally { if (log) log.navigating = false; }
}

test.describe.configure({ mode: 'parallel' });

for (const screen of SCREENS) {
  test(`AC7 ${screen}: no overlap or horizontal overflow at 5 sizes, light, dark and follow (both ways)`, async ({ page }) => {
    const errors = watchErrors(page);
    const runs: [ThemeSetting, 'light' | 'dark'][] = [['light', 'light'], ['dark', 'dark'], ['follow', 'light'], ['follow', 'dark']];
    for (const [setting, scheme] of runs) {
      // Follow is opened once and flipped live through prefers-color-scheme (no reload).
      if (setting !== 'follow' || scheme === 'light') {
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize(PLAY);
        await open(page, screen, setting, 'on');
      } else {
        await page.emulateMedia({ colorScheme: scheme });
      }
      await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
      for (const viewport of VIEWPORTS) {
        await page.setViewportSize(viewport);
        await waitForFiniteAnimations(page);
        const where = `${screen} ${setting}/${scheme} ${viewport.width}x${viewport.height}`;
        // The board and the end art refit on a ResizeObserver tick after a resize: poll, never sleep.
        await expect.poll(() => layoutProblems(page, scopeOf(screen)), { message: where }).toEqual([]);
      }
    }
    expect(errors).toEqual([]);
  });

  test(`AC9 ${screen}: glyphs are live text, unfiltered, same font in both themes, same pixels with pencil 開 and 關`, async ({ page }) => {
    const errors = watchErrors(page);
    // Reduced motion freezes the boil and the idle loops, so two loads are pixel-comparable; pencil 開
    // still draws its pencil strokes (the static wobble), 關 draws clean ones. A paused page.clock would
    // also freeze them, but then pencil 開 shows the same first boil frame for the same reason.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize(PLAY);
    const seen: Record<string, Glyph[]> = {};
    const shots: Record<string, Buffer> = {};
    for (const theme of ['light', 'dark'] as const) {
      for (const pencil of ['on', 'off'] as const) {
        await open(page, screen, theme, pencil);
        await waitForFiniteAnimations(page);
        seen[`${theme}/${pencil}`] = await glyphs(page);
        shots[`${theme}/${pencil}`] = await page.screenshot();
      }
    }
    const base = seen['light/on']!;
    expect(base.length, 'glyph nodes found').toBeGreaterThan(0);
    for (const [combo, list] of Object.entries(seen)) {
      expect(list.filter((g) => g.filtered || g.drawn).map((g) => `${g.key} ${g.filtered ?? 'drawn'}`), `${screen} ${combo}`).toEqual([]);
    }
    // Same computed family, size and weight per glyph, light vs dark (pencil 開 and 關).
    const fonts = (list: Glyph[]) => list.map((g) => `${g.key} ${g.font}`);
    expect(fonts(seen['dark/on']!)).toEqual(fonts(base));
    expect(fonts(seen['dark/off']!)).toEqual(fonts(seen['light/off']!));
    // Zero changed pixels inside every glyph box between pencil 開 and 關, in each theme.
    for (const theme of ['light', 'dark']) {
      expect(await glyphPixelDiffs(page, shots[`${theme}/on`]!, shots[`${theme}/off`]!, seen[`${theme}/on`]!), `${screen} ${theme}`).toEqual([]);
    }
    expect(errors).toEqual([]);
  });

  test(`AC10 ${screen}: theme × pencil keep every control and glyph box`, async ({ page }) => {
    const errors = watchErrors(page);
    for (const viewport of [PLAY, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport);
      // Motion on: HTML controls and HTML glyphs (SVG idle loops move only SVG children).
      // Reduced motion: every glyph, including those inside the posed SVG art.
      for (const reducedMotion of ['no-preference', 'reduce'] as const) {
        await page.emulateMedia({ reducedMotion });
        const combos: Record<string, unknown> = {};
        for (const theme of ['light', 'dark'] as const) {
          for (const pencil of ['on', 'off'] as const) {
            await open(page, screen, theme, pencil);
            await waitForFiniteAnimations(page);
            const g = await glyphs(page);
            combos[`${theme}/${pencil}`] = {
              controls: await controls(page),
              glyphs: g.filter((x) => reducedMotion === 'reduce' || !x.svg).map((x) => [x.key, x.box]),
            };
          }
        }
        const [first, ...rest] = Object.entries(combos);
        for (const [combo, boxes] of rest) expect(boxes, `${screen} ${viewport.width}x${viewport.height} ${reducedMotion}: ${combo} vs ${first![0]}`).toEqual(first![1]);
      }
    }
    expect(errors).toEqual([]);
  });
}

/** The hero's pencilled path data (the only boiling art: the title figure, src/slice/shell/main.ts). */
const heroPaths = (page: Page) => page.locator('#slice-root figure svg').evaluate((svg) => [...svg.querySelectorAll('path')].map((p) => p.getAttribute('d')).join('|'));

test('AC10 reduced motion and pencil 關 stop the boil; pencil 開 boils (controlled clock)', async ({ page }) => {
  await page.clock.install();
  await page.setViewportSize(PLAY);
  let wobble = '';
  for (const [pencil, reducedMotion, boils] of [['on', 'no-preference', true], ['on', 'reduce', false], ['off', 'no-preference', false]] as const) {
    await page.emulateMedia({ reducedMotion });
    await open(page, 'title', 'light', pencil);
    const before = await heroPaths(page);
    if (reducedMotion === 'reduce') wobble = before;
    // Five boil intervals (0.4 s each) of rAF frames on the fake clock.
    await page.clock.runFor(2000);
    if (boils) expect(await heroPaths(page), 'pencil 開 boils').not.toBe(before);
    else expect(await heroPaths(page), `pencil ${pencil}, ${reducedMotion}`).toBe(before);
  }
  // Live: turning reduced motion on freezes a boiling hero without a reload. The media-query change
  // event can land a task later (WebKit), so wait for the static wobble a reduced-motion load draws.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await open(page, 'title', 'light', 'on');
  await page.clock.runFor(1000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => heroPaths(page)).toBe(wobble);
  await page.clock.runFor(2000);
  expect(await heroPaths(page)).toBe(wobble);
});

test('AC8 the rendered theme variables are the role table values (light and dark)', async ({ page }) => {
  for (const theme of ['light', 'dark'] as const) {
    await open(page, 'title', theme, 'on');
    const css = await page.evaluate((names) => names.map((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim().toLowerCase()), roleTable.roles.map((r) => r.css));
    const want = roleTable.roles.map((r) => {
      const alpha = r.alpha?.[theme];
      const hex = r[theme].toLowerCase();
      return alpha === undefined ? hex : `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(',')},${alpha})`;
    });
    expect(css, theme).toEqual(want);
  }
});

/**
 * Map node icons are pinned to light. renderNodeIcon builds them with createRig's default theme, which
 * writes the light --r-* values inline on each icon's <svg>, and nothing re-themes them. Reported to
 * Lead/Art VS-12; it is kept as an expected failure because fixing it changes what the child sees.
 */
const PINNED_LIGHT: Partial<Record<Screen, string>> = { map: 'slice-node-icon' };

for (const screen of SCREENS) {
  test(`AC8 ${screen}: every slice svg draws with the dark role values in dark`, async ({ page }) => {
    test.fail(!!PINNED_LIGHT[screen], `${PINNED_LIGHT[screen]} keeps light role values in dark (reported to Lead/Art VS-12)`);
    await open(page, screen, 'dark', 'on');
    const pinned = await page.evaluate(() => {
      const ground = (e: Element) => getComputedStyle(e).getPropertyValue('--r-ground').trim().toLowerCase();
      const page = ground(document.documentElement);
      return [...document.querySelectorAll<SVGSVGElement>('#slice-root svg')].flatMap((svg) => {
        const own = ground(svg);
        return own !== page ? [`${svg.getAttribute('class')} ground ${own} (page ${page})`] : [];
      });
    });
    expect([...new Set(pinned)]).toEqual([]);
  });
}

/** Average fps over `frames` rAF frames or ~3 s of frame time, whichever comes first. Measurement, not a wait. */
async function measureFps(page: Page, frames = 120, maxMs = 3000): Promise<{ fps: number; frames: number; ms: number }> {
  return page.evaluate(([n, max]) => new Promise((resolve) => {
    let count = -1;
    let t0 = 0;
    const step = (t: number) => {
      if (count < 0) { t0 = t; count = 0; } else count++;
      if (count >= n! || (count > 0 && t - t0 >= max!)) resolve({ fps: (count * 1000) / (t - t0), frames: count, ms: Math.round(t - t0) });
      else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }), [frames, maxMs] as const);
}

async function throttle(page: Page, rate: number) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  return cdp;
}

function writeFps(entry: Record<string, unknown>) {
  if (!SHOTS_DIR) return;
  mkdirSync(SHOTS_DIR, { recursive: true });
  const file = join(SHOTS_DIR, 'fps.json');
  const runs = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as unknown[]) : [];
  runs.push({ at: new Date().toISOString(), ...entry });
  writeFileSync(file, `${JSON.stringify(runs, null, 2)}\n`);
}

/**
 * Fallback trigger rate, measured on the title (the only boiling screen) in headless Chromium: 1-20x
 * hold 45-60 fps and never step down; 25-40x hover around 24 and step down only sometimes; 50x
 * steps on → slow → off within about 5 s every run. VS12_THROTTLE overrides it locally.
 */
const FALLBACK_RATE = Number(process.env.VS12_THROTTLE ?? 50);

test.describe('AC14 frame rate and the pencil fallback (Chromium, CDP)', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'CPU throttling is a Chromium DevTools Protocol call');

  test('AC14 battle screen fps at 4× CPU throttle: pencil 開, 關, and after the fallback', async ({ page }, info) => {
    const result: Record<string, unknown> = { rate: 4, frames: 120 };
    for (const pencil of ['on', 'off'] as const) {
      await page.setViewportSize(PLAY);
      await open(page, 'fight', 'light', pencil);
      const cdp = await throttle(page, 4);
      result[`pencil-${pencil}`] = await measureFps(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    }
    // Fallback: let the title boil step pencil off under heavy throttle, then walk to the same fight.
    await open(page, 'title', 'light', 'on');
    const cdp = await throttle(page, FALLBACK_RATE);
    // Longer than the 6 s expect default on purpose: the monitor needs two full 2 s windows (WINDOW_MS)
    // of throttled frames to step on -> slow -> off; measured 4.8-5.3 s locally. VS-12 card 42f4207c.
    await expect(page.locator('#slice-root')).toHaveAttribute('data-pencil-runtime', 'off', { timeout: 20_000 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await page.locator('#slice-root').getByRole('button', { name: '開始爬塔' }).click();
    await page.locator('[data-node="slimePair"]').click();
    await expect(page.locator('#slice-root main')).toHaveAttribute('data-screen', 'fight');
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    result['after-fallback'] = await measureFps(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    // ≥ 24 fps is only proposed (AC14): report the numbers, assert only that they are real.
    for (const key of ['pencil-on', 'pencil-off', 'after-fallback']) {
      const { fps } = result[key] as { fps: number };
      expect(Number.isFinite(fps) && fps > 0, `${key} ${fps}`).toBe(true);
    }
    await info.attach('fps.json', { body: JSON.stringify(result, null, 2), contentType: 'application/json' });
    writeFps({ test: 'AC14', ...result });
  });

  test('fallback: under CPU throttle the boil slows, then pencil turns off for the session, silently', async ({ page }, info) => {
    await page.setViewportSize(PLAY);
    await open(page, 'title', 'light', 'on');
    const root = page.locator('#slice-root');
    await expect(root).toHaveAttribute('data-pencil-runtime', 'on');
    const text = await root.innerText();
    const before = await measureFps(page, 60);
    // Record every runtime step and the rAF frames spent in each, in the page (no polling gaps).
    await page.evaluate(() => {
      const root = document.querySelector<HTMLElement>('#slice-root')!;
      const log: { state: string; at: number; frames: number }[] = [{ state: root.dataset.pencilRuntime!, at: performance.now(), frames: 0 }];
      (window as unknown as { vs12: typeof log }).vs12 = log;
      new MutationObserver(() => log.push({ state: root.dataset.pencilRuntime!, at: performance.now(), frames: 0 }))
        .observe(root, { attributes: true, attributeFilter: ['data-pencil-runtime'] });
      const count = () => { log.at(-1)!.frames++; requestAnimationFrame(count); };
      requestAnimationFrame(count);
    });
    const cdp = await throttle(page, FALLBACK_RATE);
    // Longer than the 6 s expect default on purpose: the monitor needs two full 2 s windows (WINDOW_MS)
    // of throttled frames to step on -> slow -> off; measured 4.8-5.3 s locally. VS-12 card 42f4207c.
    await expect(root).toHaveAttribute('data-pencil-runtime', 'off', { timeout: 20_000 });
    const offFps = await measureFps(page, 30);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    const log = await page.evaluate(() => (window as unknown as { vs12: { state: string; at: number; frames: number }[] }).vs12);
    expect(log.map((l) => l.state)).toEqual(['on', 'slow', 'off']);
    const steps = {
      rate: FALLBACK_RATE, unthrottled: before,
      ...Object.fromEntries(log.slice(0, 2).map((l, i) => [l.state, { fps: (l.frames * 1000) / (log[i + 1]!.at - l.at), frames: l.frames, ms: Math.round(log[i + 1]!.at - l.at) }])),
      off: offFps,
    };
    // Off means clean, still lines: the hero path data no longer changes.
    const still = await heroPaths(page);
    await measureFps(page, 30);
    expect(await heroPaths(page)).toBe(still);
    // Session only: the saved setting stays 開 and the radio still shows it; no message for the child.
    expect(JSON.parse((await page.evaluate((k) => localStorage.getItem(k), SETTINGS))!)).toEqual({ theme: 'light', pencil: 'on' });
    await expect(page.locator('input[name="pencil"][value="on"]')).toBeChecked();
    expect(await root.innerText()).toBe(text);
    // A new session (reload) starts with pencil on again.
    await page.reload();
    await expect(root).toHaveAttribute('data-pencil-runtime', 'on');
    await info.attach('fallback.json', { body: JSON.stringify(steps, null, 2), contentType: 'application/json' });
    writeFps({ test: 'fallback', ...steps });
  });
});

test('Art review screenshots and contrast evidence (only with VS12_SHOTS_DIR)', async ({ page }) => {
  test.skip(!SHOTS_DIR, 'set VS12_SHOTS_DIR to write screenshots');
  test.setTimeout(180_000); // 36 captures plus three evidence shots; about 40 s locally.
  mkdirSync(SHOTS_DIR!, { recursive: true });
  // Reduced motion: pencil 開 keeps its static wobble and nothing moves, so captures repeat exactly.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const theme of ['light', 'dark'] as const) {
    for (const screen of SCREENS) {
      await page.setViewportSize(PLAY);
      await open(page, screen, theme, 'on');
      for (const viewport of SHOT_SIZES) {
        await page.setViewportSize(viewport);
        await expect.poll(() => layoutProblems(page, scopeOf(screen))).toEqual([]);
        await waitForFiniteAnimations(page);
        await page.screenshot({ path: join(SHOTS_DIR!, `${screen}-${theme}-${viewport.width}x${viewport.height}.png`) });
      }
    }
  }
  // AC8 known fails (tests/support/sliceContrast.ts KNOWN_FAIL_SHOTS), each in dark at 1280×720.
  await page.setViewportSize(PLAY);
  await open(page, 'title', 'dark', 'on');
  await waitForFiniteAnimations(page);
  await page.locator('#slice-root figure').screenshot({ path: join(SHOTS_DIR!, 'contrast-fail-hero-outline-dark.png') });
  await open(page, 'cast', 'dark', 'on');
  await waitForFiniteAnimations(page);
  await page.locator('[data-cast="picture"]').screenshot({ path: join(SHOTS_DIR!, 'contrast-fail-emoji-plate-dark.png') });
  // The map never shows a current node (only next / done / locked); draw the real icon on the dark ground,
  // without its pinned light variables (PINNED_LIGHT), so it shows the table's dark values being measured.
  await open(page, 'map', 'dark', 'on');
  await page.evaluate(async () => {
    const { renderNodeIcon } = await import(/* @vite-ignore */ '/src/slice/ui/slots.ts');
    const box = document.createElement('div');
    box.id = 'vs12-current-node';
    box.style.cssText = 'position:fixed;left:0;top:0;padding:24px;background:var(--r-ground);display:flex;gap:24px;z-index:9';
    for (const state of ['current', 'next', 'done']) {
      const svg = renderNodeIcon('fight', state) as SVGSVGElement;
      svg.removeAttribute('style');
      svg.style.width = '136px';
      svg.style.height = '160px';
      box.append(svg);
    }
    document.body.append(box);
  });
  await page.locator('#vs12-current-node').screenshot({ path: join(SHOTS_DIR!, 'contrast-fail-current-node-dark.png') });
});
