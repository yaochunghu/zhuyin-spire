import { test, expect, type Page } from '@playwright/test';
const KEY = 'zhuyin-spire-slice-run-v1';
const viewports = [{width:640,height:360},{width:844,height:390},{width:390,height:844},{width:1280,height:720},{width:1024,height:768}];
const packs = { swarmFodder: [['monster.bat','小蝙蝠','12 / 12'],['monster.slime','軟軟史萊姆','10 / 10']], tankFodder: [['monster.rock','小石怪','17 / 17'],['monster.slime','軟軟史萊姆','10 / 10']], slimeTriple: Array.from({length:3}, () => ['monster.slime','軟軟史萊姆','10 / 10']) };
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


async function seedMap(page: Page, third = false) {
  await page.goto('/?slice=1&seed=7');
  await page.evaluate(async (third) => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const r = await load('/src/slice/run/run.ts'); const save = await load('/src/slice/run/save.ts');
    const s = r.createSliceRun(7); r.startRun(s);
    const win = () => { for (let i=0; s.phase === 'fight' && i<200; i++) {
      const c = s.combat; const card = c.hand.find((x: {defId:string}) => x.defId === 'bo' && c.energy >= 1);
      if (card) { const p = r.playCard(s, card.uid); r.answerCast(s, p.answerTokens); } else r.endTurn(s);
    } if (s.phase !== 'reward') throw Error('fight not won'); r.pickReward(s, 'skip'); };
    r.chooseNode(s,'slimePair'); win(); if (third) { r.chooseNode(s,'tankFodder'); win(); }
    if (!save.saveSliceRun(s)) throw Error('save failed');
  }, third);
  await page.reload(); await page.locator('#slice-root').getByRole('button', {name:'繼續爬塔'}).click();
}
async function play(page: Page) {
  for (let i=0; i<120; i++) {
    const phase = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).phase, KEY);
    if (phase !== 'fight') break;
    const cast = page.locator('[data-battle="cast"]');
    if (await cast.count()) {
      const tokens = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).prompt.answerTokens as string[], KEY);
      for (const token of tokens) await cast.locator(`.slice-cast-token[data-token="${token}"]:not(:disabled)`).first().click();
      await cast.locator('[data-battle="submit"]').click(); await expect(cast).toHaveCount(0);
    } else {
      const attack = page.locator('.slice-card[data-frame="attack"]:not(:disabled)').first();
      if (await attack.count()) await attack.click(); else await page.locator('[data-battle="end-turn"]').click();
    }
  }
  await expect(page.locator('h2')).toHaveText('🎉 選一張');
  await expect(page.locator('.slice-reward-card[data-reward]')).toHaveCount(3); await expect(page.locator('[data-reward="skip"]')).toHaveText('先不要');
}
for (const pack of Object.keys(packs) as (keyof typeof packs)[]) {
  test(`${pack} plays from map to reward, targets and fork state`, async ({page}) => {
    await seedMap(page, pack === 'slimeTriple');
    await page.locator(`[data-node="${pack}"]`).click();
    const enemies = page.locator('.slice-enemy'); await expect(enemies).toHaveCount(packs[pack].length);
    for (let i=0; i<packs[pack].length; i++) {
      const [recipe,name,hp] = packs[pack][i]!;
      await expect(enemies.nth(i)).toHaveAttribute('data-recipe', recipe!);
      await expect(enemies.nth(i)).toHaveAttribute('aria-label', new RegExp(name!));
      await expect(enemies.nth(i).locator('[data-enemy-hp]')).toHaveText(hp!);
    }
    await enemies.last().click(); await expect(enemies.last()).toHaveAttribute('aria-pressed','true');
    const hp = await enemies.last().locator('[data-enemy-hp]').textContent();
    const attack = page.locator('.slice-card[data-frame="attack"]:not(:disabled)').first(); await attack.click();
    const tokens = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).prompt.answerTokens as string[], KEY);
    for (const token of tokens) await page.locator(`.slice-cast-token[data-token="${token}"]:not(:disabled)`).first().click();
    await page.locator('[data-battle="submit"]').click(); await expect(page.locator('[data-battle="cast"]')).toHaveCount(0);
    await expect(enemies.last().locator('[data-enemy-hp]')).not.toHaveText(hp!);
    await play(page); await page.getByRole('button',{name:'先不要'}).click();
    if (pack !== 'slimeTriple') {
      await expect(page.locator(`[data-node="${pack}"] .slice-node-state`)).toHaveText('完成');
      await expect(page.locator(`[data-node="${pack === 'tankFodder' ? 'swarmFodder' : 'tankFodder'}"] .slice-node-state`)).toHaveText('沒走');
      await expect(page.locator('[data-node="slimeTriple"]')).toHaveAttribute('data-state','next');
      expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).branchTaken, KEY)).toBe(pack);
    }
  });
  for (const viewport of viewports) for (const theme of ['light','dark']) test(`${pack} fits ${viewport.width}x${viewport.height} ${theme}`, async ({page}) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(theme => localStorage.setItem('zhuyin-spire-slice-settings-v1', JSON.stringify({theme,pencil:'on'})),theme);
    await seedMap(page, pack === 'slimeTriple'); await page.locator(`[data-node="${pack}"]`).click();
    expect(await layoutProblems(page,'.slice-battle')).toEqual([]);
    // Same rule as slice-battle.spec.ts (VS-05): ≥48px wide, ≥44px tall (short landscape uses --chip-h 44px).
    const small = await page.locator('.slice-battle button').evaluateAll(all => all.map(e => { const r=e.getBoundingClientRect(); return { b: e.getAttribute('aria-label') ?? e.textContent, w: r.width, h: r.height }; }).filter(x => x.w < 48 || x.h < 44).map(x => `${x.b} ${x.w}x${x.h}`));
    expect(small).toEqual([]);
  });
}

for (const pack of Object.keys(packs) as (keyof typeof packs)[]) test(`${pack} visible intents resolve over three turns`, async ({page}) => {
  await seedMap(page, pack === 'slimeTriple');
  // Prepare a valid fight snapshot via the real run module, then continue it in the UI.
  await page.evaluate(async pack => {
    const r = await import('/src/slice/run/run.ts');
    const save = await import('/src/slice/run/save.ts');
    const s = save.loadSliceRun()!; r.chooseNode(s, pack);
    // Reload restarts the fight from this snapshot; put the setup there as well.
    s.fightStart!.hp = 40; save.saveSliceRun(s);
  }, pack);
  await page.reload(); await page.locator('#slice-root').getByRole('button',{name:'繼續爬塔'}).click();
  for (let turn = 0; turn < 3; turn++) {
    const before = await page.evaluate(() => {
      const number = (s: string | null | undefined) => Number((s ?? '').split('/')[0]!.trim());
      return { hp:number(document.querySelector('[data-hero-hp]')?.textContent), block:number(document.querySelector('[data-hero-block]')?.textContent),
        enemies:[...document.querySelectorAll<HTMLElement>('.slice-enemy')].map(e => ({ id:e.dataset.enemy, chips:[...e.querySelectorAll<SVGElement>('[data-chip]')].map(c => ({kind:c.dataset.chip, value:Number(c.dataset.value), text:c.textContent!.trim(), label:c.getAttribute('aria-label')!})) })) };
    });
    let damage = 0;
    for (const enemy of before.enemies) for (const chip of enemy.chips) {
      expect(chip.label).not.toMatch(/\d\s*[×xX*＊]\s*\d/); expect(chip.label).toContain(String(chip.value));
      expect(chip.text).toBe(String(chip.value)); if (chip.kind !== 'block') damage += chip.value;
    }
    await page.locator('[data-battle="end-turn"]').click();
    const afterHp = Number((await page.locator('[data-hero-hp]').textContent())!.split('/')[0]);
    expect(before.hp - afterHp).toBe(Math.min(before.hp, Math.max(0, damage-before.block)));
    for (const enemy of before.enemies) {
      const guard = enemy.chips.find(c => c.kind === 'block');
      await expect(page.locator(`[data-enemy="${enemy.id}"] [data-enemy-block]`)).toHaveText(String(guard?.value ?? 0));
    }
  }
});
