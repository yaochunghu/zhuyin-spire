import { describe, expect, it } from 'vitest';
import { CONFUSABLE_SYMBOLS } from '../../../src/slice/run/castBank';
import { prompts as brokenPrompts, coverage as brokenCoverage } from '../../fixtures/content-gates/g1-broken';
import { checkG1 } from '../../support/contentGates/g1Zhuyin';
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
