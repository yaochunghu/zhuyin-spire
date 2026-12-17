import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isRyuuSliceEnabled, isSliceEnabled } from '../../../src/slice/flag';
import { RYUU_CARD_POOL, RYUU_CAST_CELLS } from '../../../src/slice/run/ryuuPool';
import { SLICE_CARD_POOL } from '../../../src/slice/run/rewards';
import { loadSliceRun, saveSliceRun } from '../../../src/slice/run/save';
import * as game from '../../../src/slice/run/run';

function fight(ryuu = true) {
  const s = game.createSliceRun(1414, { ryuu });
  game.startRun(s);
  game.chooseNode(s, 'slimePair');
  for (const e of s.combat!.enemies) e.hp = e.maxHp = 999;
  return s;
}
function play(s: game.SliceRun, id: string) {
  const c = s.combat!;
  c.energy = 9;
  if (!c.hand.length) c.hand.push(c.drawPile.shift() ?? c.discardPile.shift()!);
  const card = c.hand[0]!;
  card.defId = id;
  const prompt = game.playCard(s, card.uid);
  return { prompt, uid: card.uid };
}
function memory() {
  let value = '';
  return { getItem: () => value, setItem: (_key: string, next: string) => { value = next; } };
}

describe('VS-14 math cast', () => {
  it('binds every obtainable card to its specified family and tier', () => {
    const s = fight();
    for (const id of RYUU_CARD_POOL) {
      const { prompt } = play(s, id);
      const cell = RYUU_CAST_CELLS[id];
      expect(prompt.lessonFamilyId).toBe(`${cell.family}@${cell.tier}`);
      expect(prompt.choiceTokens).toHaveLength(3);
      expect(new Set(prompt.choiceTokens.map(x => [...x].length)).size).toBe(1);
      expect(game.answerCastOutcome(s, prompt.answerTokens)).toBe('success');
    }
  });
  it('spends the card and energy and offers at most one retry per fight', () => {
    const s = fight();
    let { prompt, uid } = play(s, 'ab_m001');
    const c = s.combat!;
    expect(c.energy).toBe(8);
    expect(c.hand.some(x => x.uid === uid)).toBe(false);
    const wrong = prompt.choiceTokens.find(x => x !== prompt.correctSpell)!;
    expect(game.answerCastOutcome(s, [wrong])).toBe('retry');
    expect(c.mathRetryUsed).toBe(true);
    expect(game.answerCastOutcome(s, [wrong])).toBe('fizzle');
    expect(c.discardPile.some(x => x.uid === uid)).toBe(true);
    expect(c.energy).toBe(8);
    ({ prompt, uid } = play(s, 'ab_m002'));
    expect(game.answerCastOutcome(s, [prompt.choiceTokens.find(x => x !== prompt.correctSpell)!])).toBe('fizzle');
    expect(c.discardPile.some(x => x.uid === uid)).toBe(true);
    expect(c.energy).toBe(8);
  });
  it('persists the 琉 roster and restarts a saved fight', () => {
    const s = fight(), storage = memory();
    expect(saveSliceRun(s, storage)).toBe(true);
    const restored = loadSliceRun(storage, true)!;
    expect(restored.character).toBe('abacusFist');
    expect(restored.deck).toEqual(s.deck);
    expect(restored.restartedFight).toBe(true);
  });
  it('keeps 共鳴 and 琉 saves under separate keys', () => {
    const data = new Map<string, string>();
    const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); } };
    const echo = game.createSliceRun(11);
    const ryuu = game.createSliceRun(12, { ryuu: true });
    expect(saveSliceRun(echo, storage)).toBe(true);
    expect(saveSliceRun(ryuu, storage)).toBe(true);
    expect(loadSliceRun(storage)?.seed).toBe(11);
    expect(loadSliceRun(storage, true)?.seed).toBe(12);
  });
  it('uses real choice buttons, a 64px target and the approved retry face, with answer reveal and no skip', () => {
    const panel = readFileSync('src/slice/ui/castPanel.ts', 'utf8');
    const css = readFileSync('src/slice/ui/cast.css', 'utf8');
    expect(panel).toContain("h('button', kind ? 'slice-cast-token' : 'slice-cast-choice')");
    expect(panel).toContain("faceBox('again', 'idle')");
    expect(panel).toContain("row.dataset.cast = 'reveal'");
    expect(panel).not.toMatch(/data\.battle = ['"]skip/);
    expect(css).toMatch(/\.slice-cast\[data-gate="math"\] \.slice-cast-choice \{ min-width: 64px; min-height: 64px;/);
  });
});

describe('AC1 flag-off isolation', () => {
  it('keeps the existing seeded deck, pool, cast and outcome identical with the new flag off', () => {
    const empty = { getItem: () => null } as unknown as Storage;
    expect(isSliceEnabled('?slice=1', empty)).toBe(true);
    expect(isRyuuSliceEnabled('?slice=1', empty)).toBe(false);
    expect(SLICE_CARD_POOL).toEqual(['bo', 'mo', 'po', 'he', 'ge', 'ke', 'te', 'le']);
    const run = (opts?: { ryuu?: boolean }) => {
      const s = game.createSliceRun(2026, opts);
      const deck = [...s.deck];
      game.startRun(s);
      game.chooseNode(s, 'slimePair');
      const p = game.playCard(s, s.combat!.hand[0]!.uid);
      const cast = { gate: p.gateId, family: p.lessonFamilyId, answer: p.answerTokens, bank: p.choiceTokens };
      const outcome = game.answerCastOutcome(s, p.answerTokens);
      return { deck, cast, outcome, energy: s.combat!.energy };
    };
    // Captured from the unmodified HEAD slice run with this seed.
    expect(run({ ryuu: false })).toEqual({
      deck: ['bo', 'bo', 'bo', 'bo', 'bo', 'mo', 'mo', 'mo', 'mo', 'po'],
      cast: { gate: 'zhuyin', family: 'initial:ㄇ', answer: ['ㄇ', 'ㄠ'], bank: ['ㄜ', 'ㄠ', 'ㄙ', 'ㄉ', 'ㄇ', 'ㄆ'] },
      outcome: 'success', energy: 2,
    });
    expect(run({ ryuu: false })).toEqual(run());
    const entry = readFileSync('src/main.ts', 'utf8');
    expect(entry).not.toContain('slice.ryuu');
    const shell = readFileSync('src/slice/ui/screens.ts', 'utf8');
    expect(shell).not.toMatch(/摘星擊|星光盾|雙星連閃|數星人/);
  });
});
