import { describe, expect, it } from 'vitest';
import { CONFUSABLE_SYMBOLS } from '../../../src/slice/run/castBank';
import { prompts as brokenPrompts, coverage as brokenCoverage } from '../../fixtures/content-gates/g1-broken';
import { checkG1, G1_VARIANT_FLOOR_EXCEPTIONS } from '../../support/contentGates/g1Zhuyin';
import { getRealData } from '../../support/contentGates/realData';

let realData: ReturnType<typeof getRealData>;

function loadRealData(): ReturnType<typeof getRealData> {
  realData ??= getRealData();
  return realData;
}

describe('G1 Zhuyin prompt gate', () => {
  it('reports the broken fixture item and exact rules', () => {
    const lines = checkG1(brokenPrompts, brokenCoverage, CONFUSABLE_SYMBOLS);
    expect(lines.map((line) => `${line.gate} ${line.item} [${line.rule}]`)).toEqual([
      'G1 ㄅ 貓 [ㄇㄠ] (recognize) [symbol family and first syllable]',
      'G1 ㄅ [prompt variant coverage floor]',
      'G1 ㄅ [distinct spelling coverage floor]',
    ]);
  });

  it('checks all generated and run.ts prompts against the real coverage floors', async () => {
    const real = await loadRealData();
    expect(checkG1(real.prompts, real.coverage, CONFUSABLE_SYMBOLS)).toEqual([]);
  });

  it('rejects a bank with a third tone distractor', async () => {
    const real = await loadRealData();
    const sample = real.prompts.find((prompt) => !prompt.answerTokens.includes('ˊ'))!;
    const mutated = {
      ...sample,
      bank: [...sample.bank, 'ˊ', 'ˇ', 'ˋ'],
    };
    expect(checkG1([mutated], [], CONFUSABLE_SYMBOLS)).toEqual(expect.arrayContaining([
      expect.objectContaining({ gate: 'G1', item: sample.item, rule: 'at most two tone distractors' }),
    ]));
  });
});

describe('G1 named ㄇ variant-floor exception (Lead ruling 2026-12-08)', () => {
  const row = (symbol: string, variants: number, spellings = 20) => ({
    symbol,
    variants,
    spellings,
    minVariants: 'ㄅㄆㄇ'.includes(symbol) ? 24 : 16,
    minSpellings: 'ㄅㄆㄇ'.includes(symbol) ? 12 : 8,
  });

  it('lets ㄇ through at 23 variants', () => {
    expect(checkG1([], [row('ㄇ', 23)], CONFUSABLE_SYMBOLS)).toEqual([]);
  });

  it('still fails ㄇ at 22 variants, so the exception is one step, not open', () => {
    expect(checkG1([], [row('ㄇ', 22)], CONFUSABLE_SYMBOLS).map((v) => v.rule))
      .toEqual(['prompt variant coverage floor']);
  });

  it('applies to ㄇ only: ㄅ and ㄆ at 23 variants still go red', () => {
    for (const symbol of ['ㄅ', 'ㄆ']) {
      const v = checkG1([], [row(symbol, 23)], CONFUSABLE_SYMBOLS);
      expect(v).toEqual([expect.objectContaining({
        gate: 'G1',
        item: symbol,
        rule: 'prompt variant coverage floor',
        detail: '23 variants; need 24',
      })]);
    }
  });

  it('does not lower the ㄇ distinct-spelling floor', () => {
    expect(checkG1([], [row('ㄇ', 23, 11)], CONFUSABLE_SYMBOLS).map((v) => v.rule))
      .toEqual(['distinct spelling coverage floor']);
  });

  it('records the reason next to the exception', () => {
    expect(Object.keys(G1_VARIANT_FLOOR_EXCEPTIONS)).toEqual(['ㄇ']);
    expect(G1_VARIANT_FLOOR_EXCEPTIONS['ㄇ']?.reason)
      .toBe('罵 cut from ㄇ on 2026-11-01 (Lead ruling 2026-12-08)');
  });
});
