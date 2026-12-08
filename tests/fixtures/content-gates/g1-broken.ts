// DELIBERATELY BROKEN: proves gate G1 goes red.
import type { CoverageRecord, PromptRecord } from '../../support/contentGates/g1Zhuyin';

export const prompts: PromptRecord[] = [
  {
    item: 'ㄅ 貓 [ㄇㄠ] (recognize)',
    symbol: 'ㄅ',
    wordInSymbolFamily: false,
    word: '貓',
    emoji: '🐱',
    spell: 'ㄇㄠ',
    answerTokens: ['ㄇ', 'ㄠ'],
    bank: ['ㄇ', 'ㄠ', 'ㄆ'],
  },
];

export const coverage: CoverageRecord[] = [
  { symbol: 'ㄅ', variants: 1, spellings: 1, minVariants: 24, minSpellings: 12 },
];
