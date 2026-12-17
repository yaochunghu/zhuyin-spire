import { describe, expect, it } from 'vitest';
import { getCardCastBinding, getCard } from '../../src/data/cards';
import { defaultCastingPreferences, defaultLessonProgress } from '../../src/game/profiles';
import { createSliceMathPrompt, sliceMathItems } from '../../src/slice/run/ryuuMath';
import { RYUU_CAST_CELLS, RYUU_CARD_POOL } from '../../src/slice/run/ryuuPool';

// 看準一指 is excluded: compare's >, < and = provide only three correct keys,
// below G2's eight-key minimum. Lead/QA can decide whether to change that gate.
const cells = Object.entries(RYUU_CAST_CELLS) as [keyof typeof RYUU_CAST_CELLS, typeof RYUU_CAST_CELLS[keyof typeof RYUU_CAST_CELLS]][];
function generator(seed: number) { return () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 2 ** 32); }
function draw(id: keyof typeof RYUU_CAST_CELLS, rng: () => number) {
  const def = getCard(id);
  return createSliceMathPrompt(id, { binding: getCardCastBinding(def, 'math'), mode: 'recognize', fallbackCues: def.cues, rng,
    learner: { preferences: defaultCastingPreferences(), getProgress: () => defaultLessonProgress(), saveProgress: () => {}, now: 0, speechAvailable: false } });
}
function check(id: keyof typeof RYUU_CAST_CELLS, p: ReturnType<typeof draw>) {
  const cell = RYUU_CAST_CELLS[id];
  expect(p.lessonFamilyId).toBe(`${cell.family}@${cell.tier}`);
  const item = sliceMathItems(cell).find(x => x.question === p.cue.text)!;
  expect(item).toBeDefined();
  expect([...item.operands, item.answer].every(n => n >= 0 && n <= 20)).toBe(true);
  if (cell.tier === 1) expect([...item.operands, item.answer].every(n => n <= 10)).toBe(true);
  if (item.op === 'add') expect((cell.family === 'add20' ? item.operands[0]! % 10 + item.operands[1]! % 10 < 10 : item.operands[0]! % 10 + item.operands[1]! % 10 <= 10) && item.answer === item.operands[0]! + item.operands[1]!).toBe(true);
  if (item.op === 'sub') expect(item.operands[0]! % 10 >= item.operands[1]! % 10 && item.answer === item.operands[0]! - item.operands[1]!).toBe(true);
  if (item.op === 'make10') {
    expect(item.answer + item.operands[1]!).toBe(10);
    expect(item.operands[1]! >= 1 && item.operands[1]! <= 9 && item.answer >= 1 && item.answer <= 9).toBe(true);
  }
  if (item.op === 'count') expect(item.answer).toBe(item.operands[0]);
  expect(`${p.cue.text} ${p.choiceTokens.join(' ')}`).not.toMatch(/□|除|公分|併式|because|因為/i);
  expect(p.choiceTokens).toHaveLength(3);
  expect(new Set(p.choiceTokens).size).toBe(3);
  expect(new Set(p.choiceTokens.map(x => [...x].length)).size).toBe(1);
  expect(p.choiceTokens).toContain(p.correctSpell);
  expect(Number(p.correctSpell)).toBe(item.answer);
  for (const choice of p.choiceTokens) {
    const n = Number(choice);
    expect(n).toBeGreaterThanOrEqual(0);
    expect(n).toBeLessThanOrEqual(20);
    expect(Math.abs(n - item.answer)).toBeLessThanOrEqual(2);
  }
}

describe('G2 slice math content', () => {
  it('covers only the allowed cells with at least 16 prompts and eight correct answers', () => {
    expect(RYUU_CARD_POOL).not.toContain('ab_m009');
    for (const [, cell] of cells) {
      expect(['add10@1', 'make10@1', 'count@1', 'make10@2', 'add20@2', 'count@2']).toContain(`${cell.family}@${cell.tier}`);
      const items = sliceMathItems(cell);
      expect(new Set(items.map(x => x.question)).size).toBeGreaterThanOrEqual(16);
      expect(new Set(items.map(x => x.answer)).size).toBeGreaterThanOrEqual(8);
    }
  });
  it('has no violations over 10,000 seeded draws', () => {
    const rng = generator(14);
    for (let i = 0; i < 10000; i++) {
      const id = cells[i % cells.length]![0];
      check(id, draw(id, rng));
    }
  });
  it('gates 雙星連閃 separately at add20 T2', () => {
    const rng = generator(1405);
    expect(RYUU_CAST_CELLS.ab_m005).toEqual({ family: 'add20', tier: 2 });
    for (let i = 0; i < 1000; i++) check('ab_m005', draw('ab_m005', rng));
  });
});
