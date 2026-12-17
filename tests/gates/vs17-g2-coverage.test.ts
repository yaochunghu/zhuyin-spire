import { appendFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getCard, getCardCastBinding } from '../../src/data/cards';
import { defaultCastingPreferences, defaultLessonProgress } from '../../src/game/profiles';
import type { CastingPrompt } from '../../src/game/casting/types';
import { speakableMathQuestion } from '../../src/game/casting/math/speech';
import { createSliceMathPrompt, sliceMathItems, type SliceMathItem } from '../../src/slice/run/ryuuMath';
import { RYUU_CARD_POOL, RYUU_CAST_CELLS, RYUU_STARTER_DECK } from '../../src/slice/run/ryuuPool';

type CardId = keyof typeof RYUU_CAST_CELLS;
type Cell = typeof RYUU_CAST_CELLS[CardId];
const DRAWS = 10_000;
// Simplified -> Traditional counterparts. Exclude shared characters such as 只 and 退.
const simplifiedPairs = ['个個', '几幾', '还還', '颗顆', '这這', '里裡', '进進', '减減', '数數', '写寫', '读讀', '错錯', '对對', '吗嗎', '么麼', '为為', '两兩', '双雙', '组組', '计計', '题題', '块塊', '条條', '张張', '样樣', '东東', '车車', '门門', '问問', '见見', '长長', '开開', '关關', '买買', '卖賣', '头頭', '图圖', '书書'];
const simplified = new Set(simplifiedPairs.map(pair => [...pair][0]!));
const banned = ['□', '除', '公分', '併式', 'because', '因為', '乘', '×', '÷'];
const icons = /^(?:(?:\p{Extended_Pictographic}\uFE0F?)+)/u;
function iconCount(text: string): number {
  return [...(text.match(icons)?.[0] ?? '').matchAll(/\p{Extended_Pictographic}\uFE0F?/gu)].length;
}
function numberToken(token: string): number {
  const trimmed = token.replace(/^\u2007+|\u2007+$/g, '');
  return /^\d+$/.test(trimmed) ? Number(trimmed) : NaN;
}

/** Pure draw audit: caller supplies the lookup result so missing items are reported too. */
function checkDraw(cell: Cell, p: CastingPrompt, item: SliceMathItem | undefined): string[] {
  const errors: string[] = [];
  const require = (ok: boolean, rule: string) => { if (!ok) errors.push(rule); };
  require(p.lessonFamilyId === `${cell.family}@${cell.tier}`, 'lesson family');
  require(!!item && item.question === p.cue.text, 'item lookup');
  const ceiling = cell.tier === 1 || cell.family === 'make10' ? 10 : 20;
  if (item) {
    require([...item.operands, item.answer].every(n => Number.isInteger(n) && n >= 0 && n <= (cell.tier === 1 ? 10 : 20)), 'operand/answer range');
    const [a, b] = item.operands;
    if (item.op === 'add') {
      require(a !== undefined && b !== undefined && (cell.family === 'add20' ? a % 10 + b % 10 < 10 && a + b <= 20 : a % 10 + b % 10 <= 10 && a + b <= 10), 'addition carry/range');
      require(a !== undefined && b !== undefined && item.answer === a + b, 'addition result');
    }
    if (item.op === 'sub') {
      require(a !== undefined && b !== undefined && a % 10 >= b % 10 && a - b >= 0, 'subtraction borrow/range');
      require(a !== undefined && b !== undefined && item.answer === a - b, 'subtraction result');
    }
    if (cell.family === 'make10') {
      require(item.op === 'make10' && b !== undefined && b >= 1 && b <= 9 && item.answer >= 1 && item.answer <= 9 && b + item.answer === 10, 'make10 operands/result');
      if (cell.tier === 2) require(iconCount(p.cue.text) > 0 && !/^\s/u.test(p.cue.text), 'make10 icon prefix');
    }
    if (cell.family === 'count') {
      require(item.op === 'count' && item.answer >= (cell.tier === 1 ? 3 : 11) && item.answer <= (cell.tier === 1 ? 10 : 20) && a === item.answer, 'count range/result');
      require(iconCount(p.cue.text) === item.answer, 'count icon total');
    }
    require(numberToken(p.correctSpell) === item.answer, 'correct answer');
  }
  require(p.choiceTokens.length === 3, 'choice count');
  require(new Set(p.choiceTokens).size === p.choiceTokens.length, 'duplicate choices');
  require(new Set(p.choiceTokens.map(token => [...token].length)).size <= 1, 'choice visual length');
  require(p.choiceTokens.includes(p.correctSpell), 'correct choice missing');
  for (const token of p.choiceTokens) {
    const n = numberToken(token);
    require(Number.isInteger(n) && n >= 0 && n <= ceiling, `choice range: ${JSON.stringify(token)}`);
    if (item) require(Number.isInteger(n) && Math.abs(n - item.answer) <= 2, `choice distance: ${JSON.stringify(token)}`);
  }
  for (const [field, value] of [['cue.text', p.cue.text], ['cue.word', p.cue.word], ['cue.speechText', p.cue.speechText], ['correctionText', p.correctionText], ...p.choiceTokens.map((token, i) => [`choice ${i}`, token])] as [string, string][]) {
    for (const char of value) if (simplified.has(char)) errors.push(`simplified ${field}: ${char}`);
    for (const term of banned) if (value.toLowerCase().includes(term.toLowerCase())) errors.push(`banned ${field}: ${term}`);
  }
  return errors;
}
// Mix the LCG state before scaling: consecutive low bits otherwise correlate with
// the generator's varying number of RNG calls and can hide valid prompts.
function generator(seed: number) { return () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  let mixed = seed ^ (seed >>> 16);
  mixed = Math.imul(mixed, 0x7feb352d);
  mixed ^= mixed >>> 15;
  mixed = Math.imul(mixed, 0x846ca68b);
  return ((mixed ^ (mixed >>> 16)) >>> 0) / 2 ** 32;
}; }
function draw(id: CardId, rng: () => number): CastingPrompt {
  const def = getCard(id);
  return createSliceMathPrompt(id, { binding: getCardCastBinding(def, 'math'), mode: 'recognize', fallbackCues: def.cues, rng,
    learner: { preferences: defaultCastingPreferences(), getProgress: () => defaultLessonProgress(), saveProgress: () => {}, now: 0, speechAvailable: false } });
}

describe('VS-17 G2 per-card coverage', () => {
  it('audits all starter and reward cards over 10,000 seeded draws each', () => {
    const roster = new Set<string>([...RYUU_STARTER_DECK, ...RYUU_CARD_POOL]);
    const keys = Object.keys(RYUU_CAST_CELLS);
    expect([...roster].filter(id => !keys.includes(id))).toEqual([]);
    expect([...roster].sort()).toEqual([...keys].sort());
    const exercised = new Set<string>();
    const violations: string[] = [];
    const rows: string[] = [];
    let totalViolations = 0;
    let totalPrompts = 0, totalStaticPrompts = 0, totalAnswers = 0, totalStaticAnswers = 0;
    keys.forEach((key, index) => {
      const id = key as CardId, cell = RYUU_CAST_CELLS[id];
      const items = sliceMathItems(cell), lookup = new Map(items.map(item => [item.question, item]));
      const staticAnswers = new Set(items.map(item => item.answer));
      const seen = new Set<string>(), answers = new Set<number>();
      const rng = generator(17000 + index);
      let count = 0;
      exercised.add(id);
      for (let i = 0; i < DRAWS; i++) {
        const p = draw(id, rng), item = lookup.get(p.cue.text);
        seen.add(p.cue.text);
        if (item) answers.add(item.answer);
        const errors = checkDraw(cell, p, item);
        count += errors.length;
        for (const rule of errors) violations.push(`${id} draw ${i}: ${JSON.stringify(p.cue.text)} [${rule}]`);
      }
      const coverageChecks: [boolean, string][] = [
        [lookup.size >= 16, 'static prompts < 16'], [staticAnswers.size >= 8, 'static answers < 8'],
        [seen.size >= 16, 'observed prompts < 16'], [answers.size >= 8, 'observed answers < 8'],
        [[...seen].every(question => lookup.has(question)), 'observed prompts outside static pool'],
      ];
      for (const [ok, rule] of coverageChecks) if (!ok) { count++; violations.push(`${id} coverage [${rule}]`); }
      totalViolations += count;
      totalPrompts += seen.size; totalStaticPrompts += lookup.size;
      totalAnswers += answers.size; totalStaticAnswers += staticAnswers.size;
      const role = RYUU_STARTER_DECK.includes(id) ? 'starter/reward' : 'reward';
      rows.push(`| ${id} | ${role} | ${cell.family}@${cell.tier} | ${DRAWS} | ${seen.size} / ${lookup.size} | ${answers.size} / ${staticAnswers.size} | ${count} |`);
    });
    expect([...exercised].sort()).toEqual([...roster].sort());
    const table = ['### G2 math coverage', '', '| Card id | Role | Cell | Draws | Prompts observed / static | Answers observed / static | Violations |', '| --- | --- | --- | ---: | ---: | ---: | ---: |', ...rows,
      `| Total (per-card sums) | | | ${keys.length * DRAWS} | ${totalPrompts} / ${totalStaticPrompts} | ${totalAnswers} / ${totalStaticAnswers} | ${totalViolations} |`].join('\n');
    console.log(table);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\n${table}\n`);
    expect(violations, `${table}\n${violations.join('\n')}`).toEqual([]);
  });

  it('keeps the simplified-only list separate from valid Traditional slice text', () => {
    expect(simplifiedPairs.every(pair => [...pair].length === 2 && pair[0] !== pair[1])).toBe(true);
    expect(simplified.has('只')).toBe(false);
    const traditional = Object.values(RYUU_CAST_CELLS).flatMap(cell => sliceMathItems(cell))
      .map(item => item.question + speakableMathQuestion(item.question)).join('') + '答案是 星加答裡幾個顆只退';
    expect([...traditional].filter(char => simplified.has(char))).toEqual([]);
  });

  it('detects crafted violations in every category', () => {
    const base = draw('ab_m001', generator(1));
    const check = (cell: Cell, item: SliceMathItem, patch: Partial<CastingPrompt> = {}) => {
      const prompt = { ...base, lessonFamilyId: `${cell.family}@${cell.tier}`, ...patch, cue: { ...base.cue, text: item.question, ...patch.cue } };
      return checkDraw(cell, prompt, item).join('\n');
    };
    const add = (a: number, b: number): SliceMathItem => ({ question: `${a} + ${b} = ？`, answer: a + b, operands: [a, b], op: 'add' });
    expect(check(RYUU_CAST_CELLS.ab_m001, add(8, 5))).toContain('addition carry/range');
    expect(check(RYUU_CAST_CELLS.ab_m005, add(17, 5))).toContain('addition carry/range');
    expect(check(RYUU_CAST_CELLS.ab_m005, { question: '13 - 5', answer: 8, operands: [13, 5], op: 'sub' })).toContain('subtraction borrow/range');
    for (const n of [0, 10]) expect(check(RYUU_CAST_CELLS.ab_m002, { question: 'make', answer: 10 - n, operands: [10, n], op: 'make10' })).toContain('make10 operands/result');
    expect(check(RYUU_CAST_CELLS.ab_m001, add(8, 5))).toContain('operand/answer range');
    expect(check(RYUU_CAST_CELLS.ab_m001, add(1, 1), { choiceTokens: [' 2', ' 2', ' 1'] })).toContain('duplicate choices');
    expect(check(RYUU_CAST_CELLS.ab_m001, add(1, 1), { choiceTokens: [' 2', '11', ' 6'] })).toMatch(/choice range[\s\S]*choice distance/);
    for (const field of ['text', 'speechText'] as const) {
      expect(check(RYUU_CAST_CELLS.ab_m001, add(1, 1), { cue: { ...base.cue, [field]: '个颗' } })).toContain(`simplified cue.${field}`);
    }
    expect(check(RYUU_CAST_CELLS.ab_m001, add(1, 1), { correctionText: '颗' })).toContain('simplified correctionText');
    for (const term of ['□', '除', '×']) expect(check(RYUU_CAST_CELLS.ab_m001, add(1, 1), { correctionText: term })).toContain(`banned correctionText: ${term}`);
    for (const question of [' ⭐ 有 1 顆', '有 1 顆']) expect(check(RYUU_CAST_CELLS.ab_m004, { question, answer: 9, operands: [10, 1], op: 'make10' })).toContain('make10 icon prefix');
  });
});
