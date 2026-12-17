// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { addBeads } from '../../../src/game/battle/effects';
import type { CastingPrompt } from '../../../src/game/casting/types';
import * as game from '../../../src/slice/run/run';
import { createSliceMathPrompt } from '../../../src/slice/run/ryuuMath';
import { RYUU_CAST_CELLS } from '../../../src/slice/run/ryuuPool';
import { createBattleScreen } from '../../../src/slice/ui/battle';
import { countRows, createCastPanel } from '../../../src/slice/ui/castPanel';
import { createTenFrameCounter } from '../../../src/slice/ui/tenFrame';

beforeAll(() => {
  // jsdom has no ResizeObserver; the board only uses it to refit.
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
});
afterEach(() => { document.body.replaceChildren(); });

describe('VS-15 ten-frame counter', () => {
  for (const beads of [0, 3, 9]) {
    it(`renders a 2x5 frame with ${beads} filled cells`, () => {
      const el = createTenFrameCounter(beads, 2);
      expect(el.dataset.ryuu).toBe('counter');
      const cells = [...el.querySelectorAll<HTMLElement>('[data-ryuu="cell"]')];
      expect(cells).toHaveLength(10);
      expect(cells.filter(c => c.dataset.row === '1')).toHaveLength(5);
      expect(cells.filter(c => c.dataset.row === '2')).toHaveLength(5);
      const filled = cells.map(c => c.dataset.filled === 'true');
      expect(filled.filter(Boolean)).toHaveLength(beads);
      // Top row left to right, then the bottom row.
      expect(filled).toEqual(cells.map((_, i) => i < beads));
      expect(cells.every(c => c.closest('[aria-hidden="true"]'))).toBe(true);
      expect(el.querySelector('[data-ryuu="stars"]')!.textContent).toBe(`星星 ${beads}`);
      expect(el.querySelector('[data-ryuu="constellations"]')!.textContent).toBe('星座 2');
      expect(el.getAttribute('aria-label')).toBe(`星星 ${beads} 顆，星座 2 個`);
      expect(el.getAttribute('role')).toBe('group');
    });
  }

  it('fills all ten cells if beads ever reach ten', () => {
    const el = createTenFrameCounter(12, 0);
    expect(el.querySelectorAll('[data-filled="true"]')).toHaveLength(10);
  });
});

function battle(ryuu: boolean) {
  const run = game.createSliceRun(1414, { ryuu });
  game.startRun(run);
  game.chooseNode(run, 'slimePair');
  const app = document.createElement('div');
  document.body.append(app);
  const screen = createBattleScreen(app, { run: () => run, persist: () => {}, leftFight: () => {}, reducedMotion: () => true });
  screen.render(null);
  return { run, app, screen };
}

describe('VS-15 battle board', () => {
  it('shows the counter in a 琉 fight and follows engine beads and tens', () => {
    const { run, app, screen } = battle(true);
    const counter = () => app.querySelector<HTMLElement>('.slice-hero [data-ryuu="counter"]')!;
    expect(counter()).not.toBeNull();
    expect(counter().getAttribute('aria-label')).toBe(`星星 ${run.combat!.beads} 顆，星座 ${run.combat!.tens} 個`);

    run.combat!.beads = 0;
    run.combat!.tens = 0;
    addBeads(run.combat!, 4);
    screen.render(null);
    expect(counter().querySelectorAll('[data-filled="true"]')).toHaveLength(4);
    expect(counter().querySelector('[data-ryuu="stars"]')!.textContent).toBe('星星 4');

    // 4 + 7 crosses ten: the engine banks one 星座 and keeps 1 星星.
    addBeads(run.combat!, 7);
    screen.render(null);
    expect(run.combat!.tens).toBe(1);
    expect(counter().querySelectorAll('[data-filled="true"]')).toHaveLength(run.combat!.beads);
    expect(counter().querySelector('[data-ryuu="constellations"]')!.textContent).toBe('星座 1');
    expect(counter().getAttribute('aria-label')).toBe(`星星 ${run.combat!.beads} 顆，星座 1 個`);
    screen.destroy();
  });

  it('shows no 琉 counter in the 共鳴 slice', () => {
    const { app, screen } = battle(false);
    expect(app.querySelector('[data-screen="fight"]')).not.toBeNull();
    expect(app.querySelector('[data-ryuu]')).toBeNull();
    expect(app.querySelector('.slice-ten')).toBeNull();
    expect(app.textContent).not.toMatch(/星星|星座/);
    screen.destroy();
  });
});

function mathPrompt(cardId: string, want: (p: CastingPrompt) => boolean): CastingPrompt {
  for (let seed = 1; seed < 500; seed++) {
    let x = seed;
    const rng = () => ((x = (x * 16807) % 2147483647) / 2147483647);
    const p = createSliceMathPrompt(cardId as Parameters<typeof createSliceMathPrompt>[0], { rng } as never);
    if (want(p)) return p;
  }
  throw new Error(`no prompt for ${cardId}`);
}

function panelFor(prompt: CastingPrompt) {
  const run = game.createSliceRun(1414, { ryuu: true });
  game.startRun(run);
  game.chooseNode(run, 'slimePair');
  run.prompt = prompt;
  const panel = createCastPanel({ run: () => run, persist: () => {}, reducedMotion: () => true, finished: () => {} }, { voice: false });
  document.body.append(panel.el);
  return { run, panel };
}

describe('VS-15 count@2 rows', () => {
  it('splits 11..20 icons into rows of at most five', () => {
    for (let n = 11; n <= 20; n++) {
      const g = countRows(`${'🍎'.repeat(n)} 有幾個？`)!;
      expect(g.rows.map(r => r.length)).toEqual(Array.from({ length: Math.ceil(n / 5) }, (_, i) => Math.min(5, n - i * 5)));
      expect(g.rest).toBe(' 有幾個？');
    }
    expect(countRows(`${'⭐'.repeat(10)} 有幾個？`)).toBeNull();
    expect(countRows(`${'⭐'.repeat(7)} 有 7 顆，還要幾顆才有 10 顆？`)).toBeNull();
    expect(countRows('12 + 3 = ？')).toBeNull();
  });

  it('renders count@2 icons in rows in the cast panel and keeps the question readable', () => {
    const cards = Object.keys(RYUU_CAST_CELLS);
    const card = cards.find(id => mathPrompt(id, () => true).lessonFamilyId === 'count@2');
    expect(card).toBeDefined();
    const base = mathPrompt(card!, () => true);
    const question = `${'⭐'.repeat(13)} 有幾個？`;
    const prompt = { ...base, cue: { ...base.cue, text: question, word: question } };
    const { panel } = panelFor(prompt);
    const kid = panel.el.querySelector<HTMLElement>('[data-cast="kid"]')!;
    const rows = [...kid.querySelectorAll<HTMLElement>('[data-count-row]')];
    expect(rows.map(r => r.querySelectorAll('.slice-cast-count-icon').length)).toEqual([5, 5, 3]);
    expect(rows.every(r => r.querySelectorAll('.slice-cast-count-icon').length <= 5)).toBe(true);
    expect([...kid.querySelectorAll('.slice-cast-count-icon')].every(i => i.getAttribute('aria-hidden') === 'true')).toBe(true);
    expect(kid.getAttribute('aria-label')).toBe(prompt.cue.text);
    expect(kid.textContent).toBe(prompt.cue.text);
    expect(panel.el.textContent).toContain('有幾個？');
    panel.destroy();
  });

  it('keeps 再數數看 on a count@2 retry', () => {
    const cards = Object.keys(RYUU_CAST_CELLS);
    const card = cards.find(id => mathPrompt(id, () => true).lessonFamilyId === 'count@2')!;
    const prompt = { ...mathPrompt(card, () => true), retry: true } as CastingPrompt;
    const { panel } = panelFor(prompt);
    const kid = panel.el.querySelector<HTMLElement>('[data-cast="kid"]')!;
    expect(kid.textContent).toBe(`${prompt.cue.text} 再數數看`);
    expect(kid.getAttribute('aria-label')).toBe(`${prompt.cue.text} 再數數看`);
    panel.destroy();
  });

  it('does not regroup count@1, make10 or add prompts', () => {
    for (const [id, cell] of Object.entries(RYUU_CAST_CELLS)) {
      const family = `${cell.family}@${cell.tier}`;
      if (family === 'count@2') continue;
      const prompt = mathPrompt(id, () => true);
      const { panel } = panelFor(prompt);
      const kid = panel.el.querySelector<HTMLElement>('[data-cast="kid"]')!;
      expect(kid.querySelector('[data-count-row]')).toBeNull();
      expect(kid.hasAttribute('aria-label')).toBe(false);
      expect(kid.textContent).toBe(prompt.cue.text);
      panel.destroy();
      document.body.replaceChildren();
    }
  });
});

describe('VS-15 CSS', () => {
  it('uses only --r-* roles for colour in the VS-15 rules', () => {
    const battleCss = readFileSync('src/slice/ui/battle.css', 'utf8');
    const castCss = readFileSync('src/slice/ui/cast.css', 'utf8');
    const rules = [
      ...battleCss.split('\n').filter(l => l.includes('.slice-ten')),
      ...castCss.split('\n').filter(l => l.includes('.slice-cast-count') || l.includes('data-count-rows')),
    ];
    const blocks = [battleCss.slice(battleCss.indexOf('/* VS-15')), castCss.slice(castCss.indexOf('/* VS-15'))];
    expect(rules.length).toBeGreaterThan(5);
    for (const text of [...rules, ...blocks]) expect(text).not.toMatch(/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i);
    // Every colour value in the VS-15 blocks is a role variable (or transparent).
    for (const m of blocks.join('\n').matchAll(/(?:^|[\s;{])(?:color|background):\s*([^;]+);/g)) {
      expect(m[1]).toMatch(/^(var\(--r-[\w-]+\)|transparent)$/);
    }
  });
});
