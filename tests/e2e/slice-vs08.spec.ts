import { test, expect, type Page } from '@playwright/test';
import { waitForFiniteAnimations } from './waitForFiniteAnimations';

/* VS-08 boss 塔守護獸 (boss1) on the slice board. Flag on (?slice=1), seed 7. */

const KEY = 'zhuyin-spire-slice-run-v1';
const SETTINGS = 'zhuyin-spire-slice-settings-v1';
const VIEWPORTS = [{ width: 640, height: 360 }, { width: 844, height: 390 }, { width: 390, height: 844 }, { width: 1280, height: 720 }, { width: 1024, height: 768 }];
const PLAY = { width: 1280, height: 720 };
const SHOT_SIZES = [{ width: 640, height: 360 }, { width: 390, height: 844 }];
type State = 'phase1' | 'shield' | 'bighit' | 'summon' | 'hurt' | 'defeated';
const STATES: State[] = ['phase1', 'shield', 'bighit', 'summon', 'hurt', 'defeated'];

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

/** The enemy figures (whole columns) must not overlap each other, the hero or the hand. */
async function figureProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    const cols = [...document.querySelectorAll<HTMLElement>('.slice-board-col')].map((e) => ({ id: e.dataset.recipe ?? 'hero', r: e.getBoundingClientRect() }));
    const hand = document.querySelector('.slice-bottom')!.getBoundingClientRect();
    const hit = (a: DOMRect, b: DOMRect) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
    for (const [i, a] of cols.entries()) {
      if (a.r.left < -0.5 || a.r.top < -0.5 || a.r.right > vw + 0.5 || a.r.bottom > vh + 0.5) out.push(`${a.id} outside viewport`);
      if (hit(a.r, hand)) out.push(`${a.id} overlaps the hand`);
      for (const b of cols.slice(i + 1)) if (hit(a.r, b.r)) out.push(`${a.id} overlaps ${b.id}`);
    }
    return out;
  });
}

async function smallButtons(page: Page): Promise<string[]> {
  // Same rule as slice-battle.spec.ts (VS-05): ≥48px wide, ≥44px tall.
  return page.locator('.slice-battle button').evaluateAll((all) => all.map((e) => {
    const r = e.getBoundingClientRect();
    return { b: e.getAttribute('aria-label') ?? e.textContent, w: r.width, h: r.height };
  }).filter((x) => x.w < 48 || x.h < 44).map((x) => `${x.b} ${x.w}x${x.h}`));
}

async function boardScale(page: Page): Promise<number> {
  return page.evaluate(() => Number(document.querySelector<HTMLElement>('.slice-board')!.style.getPropertyValue('--board-scale')));
}

/** Real modules only: win the three fights, rest, then pick the boss; reload restarts it from fightStart. */
async function openBoss(page: Page, theme: string) {
  await page.addInitScript(([key, value]) => localStorage.setItem(key!, JSON.stringify({ theme: value, pencil: 'on' })), [SETTINGS, theme]);
  await page.goto('/?slice=1&seed=7');
  await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const r = await load('/src/slice/run/run.ts'); const save = await load('/src/slice/run/save.ts');
    const s = r.createSliceRun(7); r.startRun(s);
    const win = () => { for (let i = 0; s.phase === 'fight' && i < 200; i++) {
      const c = s.combat; const card = c.hand.find((x: { defId: string }) => x.defId === 'bo' && c.energy >= 1);
      if (card) { const p = r.playCard(s, card.uid); r.answerCast(s, p.answerTokens); } else r.endTurn(s);
    } if (s.phase !== 'reward') throw Error('fight not won'); r.pickReward(s, 'skip'); };
    r.chooseNode(s, 'slimePair'); win(); r.chooseNode(s, 'swarmFodder'); win(); r.chooseNode(s, 'slimeTriple'); win();
    r.chooseNode(s, 'rest'); r.rest(s); r.chooseNode(s, 'boss');
    // Setup lives in fightStart (a reload restarts from it): enough 生命 to see the whole pattern.
    s.fightStart.hp = s.fightStart.maxHp = 99;
    if (!save.saveSliceRun(s)) throw Error('save failed');
  });
  await page.reload();
  await page.locator('#slice-root').getByRole('button', { name: '繼續爬塔' }).click();
  await expect(page.locator('.slice-enemy')).toHaveCount(1);
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
}

interface Chip { kind: string; value: number }
interface EnemyView { id: string; recipe: string; label: string; hp: number; hpText: string; block: number; boss: boolean; phase: string | null; pose: string; svgPose: string; hurt: boolean; chips: Chip[] }

async function readBoard(page: Page) {
  return page.evaluate(() => {
    const num = (s: string | null | undefined) => Number((s ?? '').split('/')[0]!.trim());
    return {
      hp: num(document.querySelector('[data-hero-hp]')?.textContent),
      block: num(document.querySelector('[data-hero-block]')?.textContent),
      enemies: [...document.querySelectorAll<HTMLElement>('.slice-enemy')].map((e) => ({
        id: e.dataset.enemy!, recipe: e.dataset.recipe!, label: e.getAttribute('aria-label')!,
        hpText: e.querySelector('[data-enemy-hp]')!.textContent!, hp: num(e.querySelector('[data-enemy-hp]')!.textContent),
        block: num(e.querySelector('[data-enemy-block]')!.textContent), boss: e.dataset.boss === 'true', phase: e.dataset.phase ?? null,
        pose: e.dataset.pose!, svgPose: e.querySelector<SVGElement>('svg.slice-fig-art')!.dataset.pose!, hurt: e.dataset.hurt === 'true',
        chips: [...e.querySelectorAll<SVGElement>('[data-chip]')].map((c) => ({ kind: c.dataset.chip!, value: Number(c.dataset.value ?? NaN) })),
      })) as EnemyView[],
    };
  });
}

/** Log every data-hurt and svg pose change on the enemy row, so a 520 ms state is seen whole. */
async function watchPoses(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { poseLog: string[]; poseObs?: MutationObserver };
    w.poseObs?.disconnect();
    w.poseLog = [];
    w.poseObs = new MutationObserver((list) => {
      for (const m of list) {
        const el = m.target as HTMLElement;
        if (m.attributeName === 'data-hurt') w.poseLog.push(`${el.dataset.enemy} hurt=${el.dataset.hurt ?? 'none'}`);
        if (m.attributeName === 'data-pose' && el.tagName.toLowerCase() === 'svg') w.poseLog.push(`${el.closest<HTMLElement>('.slice-enemy')?.dataset.enemy} svg=${el.dataset.pose}`);
      }
    });
    w.poseObs.observe(document.querySelector('#slice-root')!, { attributes: true, subtree: true, attributeFilter: ['data-hurt', 'data-pose'] });
  });
}
const poseLog = (page: Page) => page.evaluate(() => (window as unknown as { poseLog: string[] }).poseLog);

/** Tap the right tokens from the saved prompt, then 送出. */
async function answer(page: Page) {
  const cast = page.locator('[data-battle="cast"]');
  await expect(cast).toBeVisible();
  const tokens = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).prompt.answerTokens as string[], KEY);
  for (const token of tokens) await cast.locator(`.slice-cast-token[data-token="${token}"]:not(:disabled)`).first().click();
}

type At = (state: State) => Promise<void>;

/**
 * The whole boss fight through the real UI. Each player turn: the boss's chip
 * (and the bigHit pose with heavy 10) is read at turn start and must match what
 * end turn resolves. Attacks until HP ≤ 21, then waits for the summon, then
 * attacks again until both are down. `at` runs once at each state's first sight.
 */
async function bossFight(page: Page, at: At) {
  const seen = new Set<State>();
  const visit = async (state: State) => { if (!seen.has(state)) { seen.add(state); await at(state); await page.setViewportSize(PLAY); } };
  const boss = page.locator('.slice-enemy[data-boss="true"]');
  const facts = { shield: false, crossed: false, enter: false, phase2: false, heavy: false, summoned: false, hurt: 0, hurtFromBigHit: false };
  let summonNext = false;
  let crossedAt = -1;

  // Opening.
  await expect(boss).toHaveAttribute('data-recipe', 'monster.guardian');
  await expect(boss).toHaveAttribute('aria-label', /塔守護獸/);
  await expect(boss.locator('[data-enemy-hp]')).toHaveText('42 / 42');
  await expect(boss).toHaveAttribute('data-phase', '1');
  await visit('phase1');

  for (let turn = 0; turn < 30; turn++) {
    const start = await readBoard(page);
    const b = start.enemies.find((e) => e.boss)!;
    if (summonNext) {
      // The slime joins the turn after the summon chip showed, with its own chip.
      expect(start.enemies).toHaveLength(2);
      const slime = start.enemies[1]!;
      expect(slime).toMatchObject({ recipe: 'monster.slime', hpText: '10 / 10' });
      expect(slime.label).toContain('軟軟史萊姆');
      expect(slime.chips.length).toBeGreaterThan(0);
      facts.summoned = true;
      summonNext = false;
      await visit('summon');
    }
    const bossChip = b.chips[0];
    if (bossChip) {
      // The tell: bigHit exactly while the chip is heavy 10, held through the turn.
      const heavy = bossChip.kind === 'heavy' && bossChip.value === 10;
      expect(b.svgPose === 'bigHit', `turn ${turn} chip ${JSON.stringify(b.chips)} pose ${b.svgPose}`).toBe(heavy);
      expect(b.pose).toBe(b.svgPose);
      if (heavy) { facts.heavy = true; await visit('bighit'); }
      if (b.block > 0) { facts.shield = true; await visit('shield'); }
      if (crossedAt >= 0 && turn === crossedAt + 1) {
        // First turn after HP crossed 21: the phase-enter guard 8.
        expect(bossChip).toEqual({ kind: 'block', value: 8 });
        facts.enter = true;
      }
      if (b.phase === '2') facts.phase2 = true;
      if (b.chips.some((c) => c.kind === 'summon')) summonNext = true;
    }

    // Player turn: attack unless the boss is in phase 2 before its summon; on the
    // first heavy turn, attack only until it is hurt once (hurt from bigHit).
    const windUp = !!bossChip && bossChip.kind === 'heavy' && !facts.hurtFromBigHit;
    const waiting = facts.crossed && !facts.summoned && !windUp;
    for (let n = 0; n < 6 && !waiting; n++) {
      const attack = page.locator('.slice-card[data-frame="attack"]:not(:disabled)').first();
      if (!(await attack.count())) break;
      const before = await readBoard(page);
      await watchPoses(page);
      await attack.click();
      await answer(page);
      const freeze = !seen.has('hurt');
      if (freeze) {
        // Frozen clock: the hurt pose is held while sizes and shots are taken.
        await page.clock.pauseAt(await page.evaluate(() => Date.now() + 50));
        await page.locator('[data-battle="submit"]').click();
        await page.clock.runFor(900);
        await expect(page.locator('[data-battle="cast"]')).toHaveCount(0);
        const hit = page.locator('.slice-enemy[data-hurt="true"]');
        await expect(hit).toHaveCount(1);
        await expect(hit.locator('svg.slice-fig-art')).toHaveAttribute('data-pose', 'hurt');
        await visit('hurt');
        await page.clock.resume();
      } else {
        await page.locator('[data-battle="submit"]').click();
        await expect(page.locator('[data-battle="cast"]')).toHaveCount(0);
      }
      if (await page.locator('[data-battle="continue"]').count()) break;
      // Hurt then back to the held pose, on each enemy that lost HP.
      await expect(page.locator('.slice-enemy[data-hurt]')).toHaveCount(0);
      const now = await readBoard(page);
      const log = await poseLog(page);
      for (const e of now.enemies) {
        const was = before.enemies.find((x) => x.id === e.id);
        if (!was || e.hp >= was.hp || e.hp <= 0) continue;
        facts.hurt++;
        expect(log, e.id).toContain(`${e.id} hurt=true`);
        expect(log, e.id).toContain(`${e.id} svg=hurt`);
        expect(log.filter((x) => x.startsWith(`${e.id} svg=`)).at(-1)).toBe(`${e.id} svg=${e.pose}`);
        expect(e.svgPose).toBe(e.pose);
        if (e.pose === 'bigHit') facts.hurtFromBigHit = true;
      }
      // Chips never change inside the player turn.
      for (const e of now.enemies) if (e.hp > 0) expect(e.chips, e.id).toEqual(before.enemies.find((x) => x.id === e.id)!.chips);
      const bossNow = now.enemies.find((e) => e.boss)!;
      if (!facts.crossed && bossNow.hp <= 21) { facts.crossed = true; crossedAt = turn; break; }
      if (windUp && facts.hurtFromBigHit && !facts.summoned) break;
    }
    if (await page.locator('[data-battle="continue"]').count()) break;

    // End turn: hero loses max(0, shown damage − Block); the boss's 護盾 is its shown guard.
    const pre = await readBoard(page);
    const damage = pre.enemies.flatMap((e) => e.chips).filter((c) => !['block', 'summon'].includes(c.kind)).reduce((n, c) => n + c.value, 0);
    const guard = pre.enemies.find((e) => e.boss)!.chips.find((c) => c.kind === 'block')?.value ?? 0;
    const bossAlive = pre.enemies.find((e) => e.boss)!.hp > 0;
    await page.locator('[data-battle="end-turn"]').click();
    const post = await readBoard(page);
    expect(pre.hp - post.hp, `turn ${turn}`).toBe(Math.max(0, damage - pre.block));
    if (bossAlive) expect(post.enemies.find((e) => e.boss)!.block, `turn ${turn}`).toBe(guard);
    if (!summonNext) expect(post.enemies.length).toBe(pre.enemies.length);
  }

  // Defeated board: boss down, no chips, hand and end turn gone, 繼續 ▶ focused.
  const cont = page.locator('[data-battle="continue"]');
  await expect(cont).toBeVisible();
  await expect(cont).toHaveText('繼續 ▶');
  await expect(cont).toBeFocused();
  await expect(boss.locator('svg.slice-fig-art')).toHaveAttribute('data-pose', 'defeated');
  await expect(boss).toHaveAttribute('data-phase', '2');
  await expect(page.locator('.slice-battle [data-chip]')).toHaveCount(0);
  await expect(page.locator('[data-battle="end-turn"]')).toHaveCount(0);
  await expect(page.locator('.slice-card:not(:disabled)')).toHaveCount(0);
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).phase, KEY)).toBe('reward');
  await page.clock.runFor(900);
  await visit('defeated');
  await expect(cont).toBeFocused();
  await cont.click();
  await expect(page.locator('h2')).toHaveText('🎉 選一張');
  await expect(page.locator('.slice-reward-card[data-reward]')).toHaveCount(3); await expect(page.locator('[data-reward="skip"]')).toHaveText('先不要');

  expect(facts).toMatchObject({ shield: true, crossed: true, enter: true, phase2: true, heavy: true, summoned: true, hurtFromBigHit: true });
  expect(facts.hurt).toBeGreaterThan(3);
  expect([...seen].sort()).toEqual([...STATES].sort());
}

for (const theme of ['light', 'dark'] as const) {
  test(`boss fight: tells match resolution, phases, summon, hurt, defeated; every state fits (${theme})`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.clock.install();
    await openBoss(page, theme);
    const scales: string[] = [];
    await bossFight(page, async (state) => {
      for (const viewport of VIEWPORTS) {
        await page.setViewportSize(viewport);
        await waitForFiniteAnimations(page);
        const where = `${state} ${viewport.width}x${viewport.height} ${theme}`;
        await expect.poll(() => layoutProblems(page, '.slice-battle'), { message: where }).toEqual([]);
        await expect.poll(() => figureProblems(page), { message: where }).toEqual([]);
        await expect.poll(() => smallButtons(page), { message: where }).toEqual([]);
        if ((state === 'phase1' || state === 'summon') && viewport.width !== 844 && viewport.width !== 1024) {
          scales.push(`${state} ${viewport.width}x${viewport.height}: ${await boardScale(page)}`);
        }
      }
    });
    console.log(`board scales (${theme}):\n${scales.join('\n')}`);
  });
}

test('a reload in reward phase shows the reward screen (the defeated hold is UI only)', async ({ page }) => {
  await openBoss(page, 'light');
  await page.evaluate(async () => {
    const r = await import(/* @vite-ignore */ '/src/slice/run/run.ts'); const save = await import(/* @vite-ignore */ '/src/slice/run/save.ts');
    const s = save.loadSliceRun()!; const c = s.combat!;
    for (let i = 0; s.phase === 'fight' && i < 200; i++) {
      const card = c.hand.find((x: { defId: string }) => x.defId === 'bo' && c.energy >= 1);
      if (card) { const p = r.playCard(s, card.uid); r.answerCast(s, p.answerTokens); } else r.endTurn(s);
    }
    if (s.phase !== 'reward' || !save.saveSliceRun(s)) throw Error('boss not won');
  });
  await page.reload();
  await page.locator('#slice-root').getByRole('button', { name: '繼續爬塔' }).click();
  await expect(page.locator('h2')).toHaveText('🎉 選一張');
  await expect(page.locator('.slice-reward-card[data-reward]')).toHaveCount(3); await expect(page.locator('[data-reward="skip"]')).toHaveText('先不要');
  await expect(page.locator('[data-battle="continue"]')).toHaveCount(0);
});

test('screenshots for review (only with SHOTS_DIR)', async ({ page }) => {
  const dir = process.env.SHOTS_DIR;
  test.skip(!dir, 'set SHOTS_DIR to save screenshots');
  test.setTimeout(300_000);
  await page.clock.install();
  for (const theme of ['light', 'dark'] as const) {
    await openBoss(page, theme);
    await bossFight(page, async (state) => {
      for (const viewport of SHOT_SIZES) {
        await page.setViewportSize(viewport);
        await waitForFiniteAnimations(page);
        await page.screenshot({ path: `${dir}/${state}-${viewport.width}x${viewport.height}-${theme}.png` });
      }
    });
  }
});
