// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCastPanel } from '../../../src/slice/ui/castPanel';
import * as game from '../../../src/slice/run/run';

function setup() {
  const run = game.createSliceRun(1414, { ryuu: true });
  game.startRun(run);
  game.chooseNode(run, 'slimePair');
  const card = run.combat!.hand.find(c => c.defId === 'ab_m001' || c.defId === 'ab_m002')!;
  const before = run.combat!.energy;
  const prompt = game.playCard(run, card.uid);
  const panel = createCastPanel({ run: () => run, persist: () => {}, reducedMotion: () => true, finished: () => {} }, { voice: false });
  document.body.append(panel.el);
  return { run, card, prompt, panel, before };
}

afterEach(() => { document.body.replaceChildren(); vi.useRealTimers(); });

describe('VS-14 math panel DOM', () => {
  it('renders three equal-format buttons, gives one retry and reveals the answer after a wrong cast', () => {
    vi.useFakeTimers();
    const { run, card, prompt, panel, before } = setup();
    const choices = [...panel.el.querySelectorAll<HTMLButtonElement>('.slice-cast-choice')];
    expect(choices).toHaveLength(3);
    expect(choices.every(x => x.tagName === 'BUTTON')).toBe(true);
    const style = document.createElement('style');
    style.textContent = readFileSync('src/slice/ui/cast.css', 'utf8');
    document.head.append(style);
    for (const choice of choices) {
      const computed = getComputedStyle(choice);
      expect(computed.minWidth).toBe('64px');
      expect(computed.minHeight).toBe('64px');
    }
    style.remove();
    expect(new Set(choices.map(x => [...x.dataset.token!].length)).size).toBe(1);
    expect(panel.el.textContent).toContain(prompt.cue.text);
    expect(panel.el.querySelector('[data-battle="skip"], timer, [role="timer"]')).toBeNull();
    const wrong = choices.find(x => x.dataset.token !== prompt.correctSpell)!;
    wrong.click();
    expect(panel.el.querySelector('[data-cast="reveal"]')?.textContent).toContain(prompt.correctSpell);
    expect(run.combat!.energy).toBe(before - 1);
    expect(run.combat!.hand.some(x => x.uid === card.uid)).toBe(false);
    const again = panel.el.querySelector<HTMLButtonElement>('[data-battle="again"]');
    expect(again?.textContent).toContain('再算一次');
    again!.click();
    panel.el.querySelector<HTMLButtonElement>(`.slice-cast-choice[data-token="${wrong.dataset.token}"]`)!.click();
    expect(panel.el.querySelector('[data-cast="reveal"]')?.textContent).toContain(prompt.correctSpell);
    expect(run.combat!.discardPile.some(x => x.uid === card.uid)).toBe(true);
    expect(run.combat!.mathRetryUsed).toBe(true);
    vi.runAllTimers();
    expect(panel.el.querySelector('[data-battle="continue"]')).not.toBeNull();
    panel.destroy();
    const nextCard = run.combat!.hand.find(c => c.defId === 'ab_m001' || c.defId === 'ab_m002')!;
    const nextPrompt = game.playCard(run, nextCard.uid);
    const next = createCastPanel({ run: () => run, persist: () => {}, reducedMotion: () => true, finished: () => {} }, { voice: false });
    document.body.append(next.el);
    [...next.el.querySelectorAll<HTMLButtonElement>('.slice-cast-choice')].find(x => x.dataset.token !== nextPrompt.correctSpell)!.click();
    expect(next.el.querySelector('[data-battle="again"]')).toBeNull();
    expect(next.el.querySelector('[data-cast="reveal"]')?.textContent).toContain(nextPrompt.correctSpell);
    next.destroy();
  });
});

it('renders the existing slice title without 琉 content while the stage flag is off', async () => {
  const { createSliceScreens } = await import('../../../src/slice/ui/screens');
  const app = document.createElement('div');
  document.body.append(app);
  const svg = () => document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const screens = createSliceScreens(app, { heroFigure: svg(), titleMark: svg(), syncSettings: () => {}, newSeed: () => 1, ryuu: false });
  screens.showTitle();
  expect(app.querySelector('[data-screen="title"]')).not.toBeNull();
  expect(app.textContent).not.toMatch(/琉|數星人|摘星擊|星光盾|雙星連閃/);
  expect(app.querySelector('.slice-cast-choice, [data-ryuu]')).toBeNull();
});
