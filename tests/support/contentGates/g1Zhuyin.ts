import type { Violation } from './index';

export interface PromptRecord {
  item: string;
  symbol: string;
  wordInSymbolFamily: boolean;
  word: string;
  emoji: string;
  spell: string;
  answerTokens: string[];
  bank: string[];
}

export interface CoverageRecord {
  symbol: string;
  variants: number;
  spellings: number;
  minVariants: number;
  minSpellings: number;
}

const TONES = new Set(['ˊ', 'ˇ', 'ˋ', '˙']);

/**
 * Named G1 coverage exceptions, by symbol. Only the variant floor may be
 * relaxed here; the distinct-spelling floor is never changed by an exception.
 * Applies to the listed symbol only: every other initial keeps its floor.
 */
export const G1_VARIANT_FLOOR_EXCEPTIONS: Readonly<Record<string, { minVariants: number; reason: string }>> = {
  // 罵 cut from ㄇ on 2026-11-01 (Lead ruling 2026-12-08). ㄇ: 23 variant floor instead of 24.
  ㄇ: { minVariants: 23, reason: '罵 cut from ㄇ on 2026-11-01 (Lead ruling 2026-12-08)' },
};

/** The variant floor a symbol really has to meet, after any named exception. */
export function effectiveMinVariants(symbol: string, minVariants: number): number {
  return G1_VARIANT_FLOOR_EXCEPTIONS[symbol]?.minVariants ?? minVariants;
}

/** Check real prompt syllables and banks so malformed casts fail before playtests. */
export function checkG1(
  prompts: PromptRecord[],
  coverage: CoverageRecord[],
  confusableSymbols: readonly string[],
): Violation[] {
  const violations: Violation[] = [];
  const confusableSet = new Set(confusableSymbols);

  for (const prompt of prompts) {
    const syllable = prompt.spell.replace(/^˙/u, '');
    const item = prompt.item || `${prompt.symbol} ${JSON.stringify(prompt.word)} [${prompt.spell}]`;
    if (!prompt.wordInSymbolFamily || !syllable.startsWith(prompt.symbol)) {
      violations.push({
        gate: 'G1',
        item,
        rule: 'symbol family and first syllable',
        detail: 'cue word must be in the symbol family and spell must begin with its symbol',
      });
    }

    if (prompt.answerTokens.join('') !== prompt.spell) {
      violations.push({
        gate: 'G1',
        item,
        rule: 'complete first syllable including tone',
        detail: `answer tokens join to ${JSON.stringify(prompt.answerTokens.join(''))}`,
      });
    }

    if (new Set(prompt.bank).size !== prompt.bank.length) {
      violations.push({
        gate: 'G1',
        item,
        rule: 'bank has no duplicates',
        detail: `bank=${JSON.stringify(prompt.bank)}`,
      });
    }

    const answers = new Set(prompt.answerTokens);
    const distractors = prompt.bank.filter((token) => !answers.has(token));
    const outside = distractors.filter((token) => !confusableSet.has(token));
    if (outside.length) {
      violations.push({
        gate: 'G1',
        item,
        rule: 'confusable distractors',
        detail: `outside table: ${outside.join('')}`,
      });
    }

    const toneCount = distractors.filter((token) => TONES.has(token)).length;
    if (toneCount > 2) {
      violations.push({
        gate: 'G1',
        item,
        rule: 'at most two tone distractors',
        detail: `found ${toneCount}`,
      });
    }
  }

  for (const row of coverage) {
    const minVariants = effectiveMinVariants(row.symbol, row.minVariants);
    if (row.variants < minVariants) {
      violations.push({
        gate: 'G1',
        item: row.symbol,
        rule: 'prompt variant coverage floor',
        detail: `${row.variants} variants; need ${minVariants}`,
      });
    }
    if (row.spellings < row.minSpellings) {
      violations.push({
        gate: 'G1',
        item: row.symbol,
        rule: 'distinct spelling coverage floor',
        detail: `${row.spellings} spellings; need ${row.minSpellings}`,
      });
    }
  }

  return violations;
}
